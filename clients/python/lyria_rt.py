# Copyright 2026 Google LLC
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Drop-in replacement for the live music client of Google's Gen AI SDK.

Google shut down the Lyria RealTime API on December 15, 2026, and the official
`google-genai` SDK removed its live music client in version 3.10. This file
re-implements that client, with the same names and behavior, for a self-hosted
Lyria RealTime server (https://github.com/magenta/self-hosted-lyria-rt-alternative).
It is a single file whose only dependency is `websockets`, so nothing upstream
can change under it.

Replace `google` with `lyria_rt` in your imports and point the client at your
server; the rest of your code stays the same:

    from lyria_rt import genai              # was: from google import genai
    from lyria_rt.genai import types        # was: from google.genai import types

    client = genai.Client(http_options={"base_url": "https://YOUR-SERVER"})
    async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
      await session.set_weighted_prompts(
          prompts=[types.WeightedPrompt(text="Minimal techno", weight=1.0)])
      await session.play()
      async for message in session.receive():
        pcm = message.server_content.audio_chunks[0].data  # 48 kHz stereo 16-bit PCM

Without `base_url`, the client uses the LYRIA_RT_BASE_URL environment variable,
then a local server at http://127.0.0.1:8080. Pass `api_key` (or set
LYRIA_RT_API_KEY) only if your server sets APP_ACCESS_TOKEN.
"""

from __future__ import annotations

import base64
import contextlib
import dataclasses
import enum
import json
import logging
import os
import re
import sys
from types import ModuleType
from typing import Any, AsyncIterator, Optional
from urllib.parse import urlsplit, urlunsplit

from websockets.asyncio.client import connect as _ws_connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

__version__ = "1.0.0"
__all__ = ["genai", "types", "errors", "__version__"]

DEFAULT_BASE_URL = "http://127.0.0.1:8080"
DEFAULT_API_VERSION = "v1alpha"
# Long enough for a Cloud Run server to start from zero.
DEFAULT_CONNECT_TIMEOUT_S = 180.0
_USER_AGENT = f"lyria-rt-python/{__version__}"

logger = logging.getLogger("lyria_rt")


# ---------------------------------------------------------------------------
# Types: the live music part of google.genai.types, with the same names.
# ---------------------------------------------------------------------------


class _Enum(str, enum.Enum):
  """String enum that, like the SDK's, also accepts lowercase values."""

  @classmethod
  def _missing_(cls, value: object):
    if isinstance(value, str):
      for member in cls:
        if member.value == value.upper():
          return member
    return None


class Scale(_Enum):
  """Musical scale (key) of the generated music."""

  SCALE_UNSPECIFIED = "SCALE_UNSPECIFIED"
  C_MAJOR_A_MINOR = "C_MAJOR_A_MINOR"
  D_FLAT_MAJOR_B_FLAT_MINOR = "D_FLAT_MAJOR_B_FLAT_MINOR"
  D_MAJOR_B_MINOR = "D_MAJOR_B_MINOR"
  E_FLAT_MAJOR_C_MINOR = "E_FLAT_MAJOR_C_MINOR"
  E_MAJOR_D_FLAT_MINOR = "E_MAJOR_D_FLAT_MINOR"
  F_MAJOR_D_MINOR = "F_MAJOR_D_MINOR"
  G_FLAT_MAJOR_E_FLAT_MINOR = "G_FLAT_MAJOR_E_FLAT_MINOR"
  G_MAJOR_E_MINOR = "G_MAJOR_E_MINOR"
  A_FLAT_MAJOR_F_MINOR = "A_FLAT_MAJOR_F_MINOR"
  A_MAJOR_G_FLAT_MINOR = "A_MAJOR_G_FLAT_MINOR"
  B_FLAT_MAJOR_G_MINOR = "B_FLAT_MAJOR_G_MINOR"
  B_MAJOR_A_FLAT_MINOR = "B_MAJOR_A_FLAT_MINOR"


class MusicGenerationMode(_Enum):
  """What the model optimizes for."""

  MUSIC_GENERATION_MODE_UNSPECIFIED = "MUSIC_GENERATION_MODE_UNSPECIFIED"
  QUALITY = "QUALITY"
  DIVERSITY = "DIVERSITY"
  VOCALIZATION = "VOCALIZATION"


class LiveMusicPlaybackControl(_Enum):
  """Playback signals: play, pause, stop and reset context."""

  PLAYBACK_CONTROL_UNSPECIFIED = "PLAYBACK_CONTROL_UNSPECIFIED"
  PLAY = "PLAY"
  PAUSE = "PAUSE"
  STOP = "STOP"
  RESET_CONTEXT = "RESET_CONTEXT"


def _camel(name: str) -> str:
  first, *rest = name.split("_")
  return first + "".join(word[:1].upper() + word[1:] for word in rest)


def _snake(name: str) -> str:
  return re.sub(r"(?<=[a-z0-9])([A-Z])", r"_\1", name).lower()


def _coerce(enum_cls: type[_Enum], value: Any) -> Any:
  if value is None or isinstance(value, enum_cls):
    return value
  try:
    return enum_cls(value)
  except ValueError:
    return value  # A value newer than this file; sent as-is.


def _to_json(value: Any) -> Any:
  """What the Gemini API expects: camelCase keys, enums as strings, no nulls."""
  if isinstance(value, _Model):
    value = {f.name: getattr(value, f.name) for f in dataclasses.fields(value)}
  if isinstance(value, dict):
    return {
        (_camel(k) if isinstance(k, str) else k): _to_json(v)
        for k, v in value.items()
        if v is not None
    }
  if isinstance(value, (list, tuple)):
    return [_to_json(v) for v in value]
  if isinstance(value, enum.Enum):
    return value.value
  if isinstance(value, (bytes, bytearray)):
    return base64.b64encode(value).decode("ascii")
  return value


class _Model:
  """Base of the message types: dataclasses with the SDK's field names."""

  _bytes_fields: tuple[str, ...] = ()

  def model_dump(self, *, exclude_none: bool = False) -> dict[str, Any]:
    """The fields as a dict with snake_case keys, like the SDK's models."""
    out: dict[str, Any] = {}
    for field in dataclasses.fields(self):
      value = getattr(self, field.name)
      if isinstance(value, _Model):
        value = value.model_dump(exclude_none=exclude_none)
      elif isinstance(value, list):
        value = [
            v.model_dump(exclude_none=exclude_none) if isinstance(v, _Model) else v
            for v in value
        ]
      if value is None and exclude_none:
        continue
      out[field.name] = value
    return out

  @classmethod
  def _from_json(cls, data: Any) -> Any:
    """From the server's camelCase JSON; fields this file doesn't know are skipped."""
    if data is None or isinstance(data, cls):
      return data
    names = {field.name for field in dataclasses.fields(cls)}
    kwargs = {}
    for key, value in data.items():
      name = _snake(key)
      if name not in names:
        continue
      nested = _NESTED.get((cls, name))
      if nested is not None and value is not None:
        typ, many = nested
        value = [typ._from_json(v) for v in value] if many else typ._from_json(value)
      elif name in cls._bytes_fields and isinstance(value, str):
        value = base64.b64decode(value)
      kwargs[name] = value
    return cls(**kwargs)


@dataclasses.dataclass
class HttpOptions(_Model):
  """Where your server is: `base_url` is e.g. https://YOUR-SERVER."""

  base_url: Optional[str] = None
  api_version: Optional[str] = None
  headers: Optional[dict[str, str]] = None
  timeout: Optional[int] = None  # Milliseconds to wait for a connection.


@dataclasses.dataclass
class WeightedPrompt(_Model):
  """A text prompt and its weight; weights are relative to each other."""

  text: Optional[str] = None
  weight: Optional[float] = None


@dataclasses.dataclass
class LiveMusicGenerationConfig(_Model):
  """Music generation settings."""

  temperature: Optional[float] = None
  top_k: Optional[int] = None
  seed: Optional[int] = None
  guidance: Optional[float] = None
  bpm: Optional[int] = None
  density: Optional[float] = None
  brightness: Optional[float] = None
  scale: Optional[Scale] = None
  mute_bass: Optional[bool] = None
  mute_drums: Optional[bool] = None
  only_bass_and_drums: Optional[bool] = None
  music_generation_mode: Optional[MusicGenerationMode] = None

  def __post_init__(self):
    self.scale = _coerce(Scale, self.scale)
    self.music_generation_mode = _coerce(MusicGenerationMode, self.music_generation_mode)


@dataclasses.dataclass
class LiveMusicClientSetup(_Model):
  model: Optional[str] = None


@dataclasses.dataclass
class LiveMusicClientContent(_Model):
  weighted_prompts: Optional[list[WeightedPrompt]] = None


@dataclasses.dataclass
class LiveMusicClientMessage(_Model):
  setup: Optional[LiveMusicClientSetup] = None
  client_content: Optional[LiveMusicClientContent] = None
  music_generation_config: Optional[LiveMusicGenerationConfig] = None
  playback_control: Optional[LiveMusicPlaybackControl] = None

  def __post_init__(self):
    self.playback_control = _coerce(LiveMusicPlaybackControl, self.playback_control)


@dataclasses.dataclass
class LiveMusicConnectParameters(_Model):
  model: Optional[str] = None


@dataclasses.dataclass
class LiveMusicSetWeightedPromptsParameters(_Model):
  weighted_prompts: Optional[list[WeightedPrompt]] = None


@dataclasses.dataclass
class LiveMusicSetConfigParameters(_Model):
  music_generation_config: Optional[LiveMusicGenerationConfig] = None


@dataclasses.dataclass
class LiveMusicSourceMetadata(_Model):
  client_content: Optional[LiveMusicClientContent] = None
  music_generation_config: Optional[LiveMusicGenerationConfig] = None


@dataclasses.dataclass
class AudioChunk(_Model):
  """Audio from the server: `data` is raw PCM (48 kHz, stereo, 16-bit)."""

  _bytes_fields = ("data",)

  data: Optional[bytes] = None
  mime_type: Optional[str] = None
  source_metadata: Optional[LiveMusicSourceMetadata] = None


@dataclasses.dataclass
class LiveMusicServerContent(_Model):
  audio_chunks: Optional[list[AudioChunk]] = None


@dataclasses.dataclass
class LiveMusicServerSetupComplete(_Model):
  pass


@dataclasses.dataclass
class LiveMusicFilteredPrompt(_Model):
  text: Optional[str] = None
  filtered_reason: Optional[str] = None


@dataclasses.dataclass
class LiveMusicServerMessage(_Model):
  """A message from the server: usually `server_content.audio_chunks`."""

  setup_complete: Optional[LiveMusicServerSetupComplete] = None
  server_content: Optional[LiveMusicServerContent] = None
  filtered_prompt: Optional[LiveMusicFilteredPrompt] = None


# (class, field) -> (type of the field's values, whether it's a list).
_NESTED: dict[tuple[type, str], tuple[type, bool]] = {
    (LiveMusicClientMessage, "setup"): (LiveMusicClientSetup, False),
    (LiveMusicClientMessage, "client_content"): (LiveMusicClientContent, False),
    (LiveMusicClientMessage, "music_generation_config"): (LiveMusicGenerationConfig, False),
    (LiveMusicClientContent, "weighted_prompts"): (WeightedPrompt, True),
    (LiveMusicSetWeightedPromptsParameters, "weighted_prompts"): (WeightedPrompt, True),
    (LiveMusicSetConfigParameters, "music_generation_config"): (LiveMusicGenerationConfig, False),
    (LiveMusicSourceMetadata, "client_content"): (LiveMusicClientContent, False),
    (LiveMusicSourceMetadata, "music_generation_config"): (LiveMusicGenerationConfig, False),
    (AudioChunk, "source_metadata"): (LiveMusicSourceMetadata, False),
    (LiveMusicServerContent, "audio_chunks"): (AudioChunk, True),
    (LiveMusicServerMessage, "setup_complete"): (LiveMusicServerSetupComplete, False),
    (LiveMusicServerMessage, "server_content"): (LiveMusicServerContent, False),
    (LiveMusicServerMessage, "filtered_prompt"): (LiveMusicFilteredPrompt, False),
}


# ---------------------------------------------------------------------------
# Errors: like google.genai.errors.
# ---------------------------------------------------------------------------


class APIError(Exception):
  """An error from the server, like `google.genai.errors.APIError`.

  When the server closes the connection, `code` is the WebSocket close code
  (1008: wrong API key or unknown model, 1013: busy, 4000: paused too long)
  and `message` says why.
  """

  code: int
  status: Optional[str] = None
  message: Optional[str] = None

  def __init__(self, code: int, response_json: Any, response: Any = None):
    if isinstance(response_json, list) and len(response_json) == 1:
      response_json = response_json[0]
    self.response = response
    self.details = response_json
    if isinstance(response_json, dict):
      error = response_json.get("error")
      error = error if isinstance(error, dict) else {}
      self.message = response_json.get("message", error.get("message"))
      self.status = response_json.get("status", error.get("status"))
      code = code or response_json.get("code", error.get("code"))
    else:
      self.message = response_json if isinstance(response_json, str) else None
      self.status = None
    self.code = code
    super().__init__(f"{self.code} {self.status}. {self.details}")

  @classmethod
  def raise_error(cls, status_code: int, response_json: Any, response: Any = None) -> None:
    """Raises ClientError (4xx), ServerError (5xx) or APIError (anything else)."""
    raise _error_for(status_code, response_json, response)


class ClientError(APIError):
  """A 4xx error, e.g. the server refused the connection."""


class ServerError(APIError):
  """A 5xx error."""


def _error_for(code: int, response_json: Any, response: Any = None) -> APIError:
  if 400 <= code < 500:
    return ClientError(code, response_json, response)
  if 500 <= code < 600:
    return ServerError(code, response_json, response)
  return APIError(code, response_json, response)


def _closed_error(exc: ConnectionClosed) -> APIError:
  """The error the SDK raises when the server closes the connection."""
  if exc.rcvd is not None:
    return _error_for(exc.rcvd.code, exc.rcvd.reason)
  return _error_for(1006, "Abnormal closure.")


# ---------------------------------------------------------------------------
# Client: client.aio.live.music.connect(...), like google.genai.Client.
# ---------------------------------------------------------------------------


def _t_model(model: str) -> str:
  """`lyria-realtime-exp` -> `models/lyria-realtime-exp`, as the SDK does."""
  if not model or not isinstance(model, str):
    raise ValueError("model is required and must be a string")
  if ".." in model or "?" in model or "&" in model:
    raise ValueError("invalid model parameter")
  if model.startswith(("models/", "tunedModels/")):
    return model
  return f"models/{model}"


class _ApiClient:
  """Connection settings: the SDK's BaseApiClient, reduced to live music."""

  vertexai = False

  def __init__(self, api_key: Optional[str], http_options: Any):
    if isinstance(http_options, HttpOptions):
      opts = http_options
    else:
      known = {field.name for field in dataclasses.fields(HttpOptions)}
      opts = HttpOptions(**{k: v for k, v in dict(http_options or {}).items() if k in known})
    self.api_key = api_key or os.environ.get("LYRIA_RT_API_KEY") or None
    self.base_url = opts.base_url or os.environ.get("LYRIA_RT_BASE_URL") or DEFAULT_BASE_URL
    self.api_version = opts.api_version or DEFAULT_API_VERSION
    self.headers = dict(opts.headers or {})
    self.connect_timeout_s = opts.timeout / 1000 if opts.timeout else DEFAULT_CONNECT_TIMEOUT_S

  def music_url(self) -> str:
    base = self.base_url if "://" in self.base_url else f"http://{self.base_url}"
    parts = urlsplit(base)
    scheme = {"http": "ws", "ws": "ws", "https": "wss", "wss": "wss"}.get(parts.scheme.lower())
    if scheme is None:
      raise ValueError(f"base_url must be an http(s):// or ws(s):// URL, not {self.base_url!r}")
    path = (f"{parts.path.rstrip('/')}/ws/google.ai.generativelanguage."
            f"{self.api_version}.GenerativeService.BidiGenerateMusic")
    return urlunsplit((scheme, parts.netloc, path, "", ""))

  def ws_headers(self) -> dict[str, str]:
    headers = dict(self.headers)
    if self.api_key:
      headers["x-goog-api-key"] = self.api_key
    return headers


class AsyncMusicSession:
  """A live music session, as returned by `client.aio.live.music.connect`."""

  def __init__(self, api_client: _ApiClient, websocket: Any):
    self._api_client = api_client
    self._ws = websocket

  async def set_weighted_prompts(self, prompts: list[WeightedPrompt]) -> None:
    """Steers the music with weighted text prompts."""
    await self._ws.send(json.dumps(
        {"clientContent": {"weightedPrompts": [_to_json(p) for p in prompts]}}))

  async def set_music_generation_config(self, config: LiveMusicGenerationConfig) -> None:
    """Updates the generation settings."""
    await self._ws.send(json.dumps({"musicGenerationConfig": _to_json(config) or {}}))

  async def _send_control_signal(self, playback_control: LiveMusicPlaybackControl) -> None:
    control = LiveMusicPlaybackControl(playback_control)
    await self._ws.send(json.dumps({"playbackControl": control.value}))

  async def play(self) -> None:
    """Starts or resumes the music."""
    await self._send_control_signal(LiveMusicPlaybackControl.PLAY)

  async def pause(self) -> None:
    """Pauses the music; `play` resumes it."""
    await self._send_control_signal(LiveMusicPlaybackControl.PAUSE)

  async def stop(self) -> None:
    """Stops the music and resets its context, keeping prompts and config."""
    await self._send_control_signal(LiveMusicPlaybackControl.STOP)

  async def reset_context(self) -> None:
    """Resets the context without stopping, keeping prompts and config."""
    await self._send_control_signal(LiveMusicPlaybackControl.RESET_CONTEXT)

  async def receive(self) -> AsyncIterator[LiveMusicServerMessage]:
    """Yields the server's messages (audio) until the connection closes.

    Like the SDK, raises `errors.APIError` when the connection closes.
    """
    while True:
      yield await self._receive()

  async def _receive(self) -> LiveMusicServerMessage:
    try:
      raw = await self._ws.recv()
    except ConnectionClosed as e:
      raise _closed_error(e) from None
    try:
      response = json.loads(raw) if raw else {}
    except json.JSONDecodeError as e:
      raise ValueError(f"Failed to parse response: {raw!r}") from e
    return LiveMusicServerMessage._from_json(response)

  async def close(self) -> None:
    """Closes the connection."""
    await self._ws.close()


class AsyncLiveMusic:
  """`client.aio.live.music`."""

  def __init__(self, api_client: _ApiClient):
    self._api_client = api_client

  @contextlib.asynccontextmanager
  async def connect(self, *, model: str) -> AsyncIterator[AsyncMusicSession]:
    """Opens a live music session.

    `models/lyria-realtime-exp` plays your server's default model; ask for e.g.
    `models/mrt2_small` or `models/mrt2_base` to pick one.
    """
    api = self._api_client
    url = api.music_url()
    setup = json.dumps({"setup": {"model": _t_model(model)}})
    try:
      async with _ws_connect(url, additional_headers=api.ws_headers(),
                             user_agent_header=_USER_AGENT,
                             open_timeout=api.connect_timeout_s) as ws:
        try:
          await ws.send(setup)
          logger.info(await ws.recv())  # setupComplete
        except ConnectionClosed as e:  # E.g. wrong API key or unknown model.
          raise _closed_error(e) from None
        yield AsyncMusicSession(api_client=api, websocket=ws)
    except InvalidStatus as e:
      status = e.response.status_code
      raise _error_for(status, f"{url} refused the connection (HTTP {status})") from None


class AsyncLive:
  """`client.aio.live`: only `music` is available."""

  def __init__(self, api_client: _ApiClient):
    self.music = AsyncLiveMusic(api_client)

  def connect(self, *args: Any, **kwargs: Any):
    raise NotImplementedError(
        "lyria_rt only implements live music: use client.aio.live.music.connect(...)")


def _missing(owner: str, name: str) -> AttributeError:
  return AttributeError(
      f"{owner} has no {name!r}: lyria_rt only implements live music "
      "(client.aio.live.music). Keep using google-genai for everything else.")


class AsyncClient:
  """`client.aio`."""

  def __init__(self, api_client: _ApiClient):
    self._api_client = api_client
    self.live = AsyncLive(api_client)

  def __getattr__(self, name: str):
    if name.startswith("_"):
      raise AttributeError(name)
    raise _missing("client.aio", name)

  async def aclose(self) -> None:
    """Nothing to release; sessions close when their `async with` ends."""

  async def __aenter__(self) -> AsyncClient:
    return self

  async def __aexit__(self, *exc_info: Any) -> None:
    await self.aclose()


class Client:
  """Drop-in for `google.genai.Client`, with live music (`client.aio.live.music`).

  Args:
    api_key: Your server's APP_ACCESS_TOKEN, if it sets one. Defaults to the
      LYRIA_RT_API_KEY environment variable.
    http_options: `{"base_url": "https://YOUR-SERVER"}`, optionally with
      `api_version`, `headers` and `timeout` (milliseconds to wait for a
      connection). Without `base_url`: LYRIA_RT_BASE_URL, then
      http://127.0.0.1:8080.
    **unused: The SDK's other arguments (vertexai, project, ...) are accepted
      and ignored.
  """

  def __init__(self, *, api_key: Optional[str] = None, http_options: Any = None,
               **unused: Any):
    del unused
    self._api_client = _ApiClient(api_key, http_options)
    self._aio = AsyncClient(self._api_client)

  @property
  def aio(self) -> AsyncClient:
    return self._aio

  def __getattr__(self, name: str):
    if name.startswith("_"):
      raise AttributeError(name)
    raise _missing("client", name)

  def close(self) -> None:
    """Nothing to release; sessions close when their `async with` ends."""

  def __enter__(self) -> Client:
    return self

  def __exit__(self, *exc_info: Any) -> None:
    self.close()


# ---------------------------------------------------------------------------
# Namespaces that mirror the SDK's modules.
# ---------------------------------------------------------------------------


class types:  # pylint: disable=invalid-name
  """`google.genai.types`, live music part."""

  Scale = Scale
  MusicGenerationMode = MusicGenerationMode
  LiveMusicPlaybackControl = LiveMusicPlaybackControl
  HttpOptions = HttpOptions
  WeightedPrompt = WeightedPrompt
  LiveMusicGenerationConfig = LiveMusicGenerationConfig
  LiveMusicClientSetup = LiveMusicClientSetup
  LiveMusicClientContent = LiveMusicClientContent
  LiveMusicClientMessage = LiveMusicClientMessage
  LiveMusicConnectParameters = LiveMusicConnectParameters
  LiveMusicSetWeightedPromptsParameters = LiveMusicSetWeightedPromptsParameters
  LiveMusicSetConfigParameters = LiveMusicSetConfigParameters
  LiveMusicSourceMetadata = LiveMusicSourceMetadata
  AudioChunk = AudioChunk
  LiveMusicServerContent = LiveMusicServerContent
  LiveMusicServerSetupComplete = LiveMusicServerSetupComplete
  LiveMusicFilteredPrompt = LiveMusicFilteredPrompt
  LiveMusicServerMessage = LiveMusicServerMessage


class errors:  # pylint: disable=invalid-name
  """`google.genai.errors`."""

  APIError = APIError
  ClientError = ClientError
  ServerError = ServerError


class genai:  # pylint: disable=invalid-name
  """`google.genai`: `genai.Client`, `genai.types` and `genai.errors`."""

  Client = Client
  types = types
  errors = errors
  __version__ = __version__


def _register(name: str, namespace: type) -> None:
  """Make `import lyria_rt.<name>` work like importing an SDK module."""
  module = ModuleType(f"{__name__}.{name}", namespace.__doc__)
  module.__dict__.update(
      {k: v for k, v in vars(namespace).items() if not k.startswith("__") or k == "__version__"})
  sys.modules[module.__name__] = module


# So `from lyria_rt.genai import types` works, like `from google.genai import types`.
for _name, _namespace in (("genai", genai), ("genai.types", types), ("genai.errors", errors),
                          ("types", types), ("errors", errors)):
  _register(_name, _namespace)
del _name, _namespace
