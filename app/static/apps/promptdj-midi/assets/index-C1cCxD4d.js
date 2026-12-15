(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))s(i);new MutationObserver(i=>{for(const r of i)if(r.type==="childList")for(const n of r.addedNodes)n.tagName==="LINK"&&n.rel==="modulepreload"&&s(n)}).observe(document,{childList:!0,subtree:!0});function e(i){const r={};return i.integrity&&(r.integrity=i.integrity),i.referrerPolicy&&(r.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?r.credentials="include":i.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function s(i){if(i.ep)return;i.ep=!0;const r=e(i);fetch(i.href,r)}})();/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */class F{get text(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(s=>typeof s?.text=="string"&&!s?.thought?s.text:"").filter(Boolean);return e.length>0?e.join(""):void 0}get data(){const t=this.serverContent?.modelTurn?.parts;if(!t?.length)return;const e=t.map(s=>s?.inlineData?.data||"").filter(Boolean);return e.length>0?e.join(""):void 0}static fromRaw(t){return Object.assign(new F,t)}}class O{get audioChunk(){return this.serverContent?.audioChunks?.[0]}static fromRaw(t){return Object.assign(new O,t)}}function bt(){try{if(typeof sessionStorage<"u"){let o=sessionStorage.getItem("__ais_cid");return(!o||!/^[a-zA-Z0-9_-]{8,128}$/.test(o))&&(o=typeof crypto<"u"&&typeof crypto.randomUUID=="function"?crypto.randomUUID():Array.from({length:24},()=>Math.floor(Math.random()*16).toString(16)).join(""),sessionStorage.setItem("__ais_cid",o)),o}}catch{}return"anonclient0001"}async function E(o,t){const e=await fetch(o,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":bt()},body:JSON.stringify(t)}),s=await e.json().catch(()=>({}));if(!e.ok)throw new Error(s.error||`Request failed with status ${e.status}`);return s}async function lt(o,t){const e=await fetch(o,{method:"POST",headers:{"Content-Type":"application/json","x-client-id":bt()},body:JSON.stringify(t)});if(!e.ok){const i=await e.json().catch(()=>({}));throw new Error(i.error||`Request failed with status ${e.status}`)}async function*s(){if(!e.body)return;const i=e.body.getReader(),r=new TextDecoder;let n="";for(;;){const{value:c,done:a}=await i.read();if(a)break;n+=r.decode(c,{stream:!0});const h=n.split(`
`);n=h.pop()||"";for(const p of h)p.trim()&&(yield JSON.parse(p))}n.trim()&&(yield JSON.parse(n))}return s()}function ct(){return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/api/live-ws`}class Lt{constructor(t){this.models={generateContent:async e=>await E("/api/generate-content",e),generateContentStream:async e=>await lt("/api/generate-content-stream",e),generateImages:async e=>await E("/api/generate-images",e),generateVideos:async e=>await E("/api/generate-videos",e),embedContent:async e=>await E("/api/embed-content",e)},this.operations={getVideosOperation:async e=>await E("/api/videos-operation",e)},this.chats={create:e=>{const s=Math.random().toString(36).slice(2)+"_"+Date.now().toString(36),{model:i,config:r,history:n}=e||{};return{sendMessage:async c=>await E("/api/chat-message",{sessionId:s,model:i,config:r,history:n,message:c?.message,msgConfig:c?.config}),sendMessageStream:async c=>await lt("/api/chat-stream",{sessionId:s,model:i,config:r,history:n,message:c?.message,msgConfig:c?.config})}}},this.live={connect:e=>new Promise((s,i)=>{const r=new WebSocket(ct());let n=!1,c=!1;const a=[],h=l=>{r.readyState===WebSocket.OPEN&&r.send(JSON.stringify(l))},p={setupComplete:{},sendRealtimeInput:l=>{h({type:"sendRealtimeInput",params:l})},sendClientContent:l=>{h({type:"sendClientContent",params:l})},sendToolResponse:l=>{h({type:"sendToolResponse",params:l})},close:()=>{h({type:"close"}),r.close()},conn:{close:()=>r.close()}};r.onopen=()=>{h({type:"connect_live",model:e?.model,config:e?.config,apiVersion:this.apiVersion})},r.onmessage=l=>{try{const d=JSON.parse(String(l.data));if(d.type==="connected")p.setupComplete=d.setupComplete||{},n=!0,s(p),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0;a.length>0;){const u=a.shift();e?.callbacks?.onmessage?.(F.fromRaw(u))}});else if(d.type==="message")c?e?.callbacks?.onmessage?.(F.fromRaw(d.data)):a.push(d.data);else if(d.type==="error"){const u=new Error(d.message||"Live WebSocket error");u.error=u,n||(n=!0,i(u)),e?.callbacks?.onerror?.(u)}else d.type==="close"&&e?.callbacks?.onclose?.({code:d.code||1e3,reason:d.reason||""})}catch(d){console.error("[genaiProxy] Failed to parse WS message:",d)}},r.onerror=l=>{n||(n=!0,i(l)),e?.callbacks?.onerror?.(l)},r.onclose=l=>{n||(n=!0,i(new Error(`WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}}),music:{connect:e=>new Promise((s,i)=>{const r=new WebSocket(ct());let n=!1,c=!1;const a=[],h=l=>{r.readyState===WebSocket.OPEN&&r.send(JSON.stringify(l))},p={setWeightedPrompts:async l=>{h({type:"setWeightedPrompts",params:l})},setMusicGenerationConfig:async l=>{h({type:"setMusicGenerationConfig",params:l})},play:()=>{h({type:"play"})},pause:()=>{h({type:"pause"})},stop:()=>{h({type:"stop"})},resetContext:()=>{h({type:"resetContext"})},close:()=>{h({type:"close"}),r.close()},conn:{close:()=>r.close()}};r.onopen=()=>{h({type:"connect_music",model:e?.model,apiVersion:this.apiVersion||"v1alpha"})},r.onmessage=l=>{try{const d=JSON.parse(String(l.data));if(d.type==="connected")n=!0,s(p),queueMicrotask(()=>{for(e?.callbacks?.onopen?.(),c=!0,a.some(u=>u?.setupComplete)||e?.callbacks?.onmessage?.(O.fromRaw({setupComplete:{}}));a.length>0;){const u=a.shift();e?.callbacks?.onmessage?.(O.fromRaw(u))}});else if(d.type==="message")c?e?.callbacks?.onmessage?.(O.fromRaw(d.data)):a.push(d.data);else if(d.type==="error"){const u=new Error(d.message||"Live Music WebSocket error");n||(n=!0,i(u)),e?.callbacks?.onerror?.(u)}else d.type==="close"&&e?.callbacks?.onclose?.({code:d.code||1e3,reason:d.reason||""})}catch(d){console.error("[genaiProxy] Failed to parse Music WS message:",d)}},r.onerror=l=>{n||(n=!0,i(l)),e?.callbacks?.onerror?.(l)},r.onclose=l=>{n||(n=!0,i(new Error(`Music WebSocket closed before connect (${l.code})`))),e?.callbacks?.onclose?.(l)}})}},this.apiVersion=t?.apiVersion||t?.httpOptions?.apiVersion}}/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const V=globalThis,tt=V.ShadowRoot&&(V.ShadyCSS===void 0||V.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,et=Symbol(),ht=new WeakMap;let xt=class{constructor(t,e,s){if(this._$cssResult$=!0,s!==et)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=t,this.t=e}get styleSheet(){let t=this.o;const e=this.t;if(tt&&t===void 0){const s=e!==void 0&&e.length===1;s&&(t=ht.get(e)),t===void 0&&((this.o=t=new CSSStyleSheet).replaceSync(this.cssText),s&&ht.set(e,t))}return t}toString(){return this.cssText}};const Nt=o=>new xt(typeof o=="string"?o:o+"",void 0,et),R=(o,...t)=>{const e=o.length===1?o[0]:t.reduce((s,i,r)=>s+(n=>{if(n._$cssResult$===!0)return n.cssText;if(typeof n=="number")return n;throw Error("Value passed to 'css' function must be a 'css' function result: "+n+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(i)+o[r+1],o[0]);return new xt(e,o,et)},Rt=(o,t)=>{if(tt)o.adoptedStyleSheets=t.map(e=>e instanceof CSSStyleSheet?e:e.styleSheet);else for(const e of t){const s=document.createElement("style"),i=V.litNonce;i!==void 0&&s.setAttribute("nonce",i),s.textContent=e.cssText,o.appendChild(s)}},dt=tt?o=>o:o=>o instanceof CSSStyleSheet?(t=>{let e="";for(const s of t.cssRules)e+=s.cssText;return Nt(e)})(o):o;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:Bt,defineProperty:jt,getOwnPropertyDescriptor:Ht,getOwnPropertyNames:Vt,getOwnPropertySymbols:Ft,getPrototypeOf:Wt}=Object,q=globalThis,pt=q.trustedTypes,Gt=pt?pt.emptyScript:"",zt=q.reactiveElementPolyfillSupport,D=(o,t)=>o,W={toAttribute(o,t){switch(t){case Boolean:o=o?Gt:null;break;case Object:case Array:o=o==null?o:JSON.stringify(o)}return o},fromAttribute(o,t){let e=o;switch(t){case Boolean:e=o!==null;break;case Number:e=o===null?null:Number(o);break;case Object:case Array:try{e=JSON.parse(o)}catch{e=null}}return e}},st=(o,t)=>!Bt(o,t),ut={attribute:!0,type:String,converter:W,reflect:!1,useDefault:!1,hasChanged:st};Symbol.metadata??=Symbol("metadata"),q.litPropertyMetadata??=new WeakMap;let P=class extends HTMLElement{static addInitializer(t){this._$Ei(),(this.l??=[]).push(t)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(t,e=ut){if(e.state&&(e.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(t)&&((e=Object.create(e)).wrapped=!0),this.elementProperties.set(t,e),!e.noAccessor){const s=Symbol(),i=this.getPropertyDescriptor(t,s,e);i!==void 0&&jt(this.prototype,t,i)}}static getPropertyDescriptor(t,e,s){const{get:i,set:r}=Ht(this.prototype,t)??{get(){return this[e]},set(n){this[e]=n}};return{get:i,set(n){const c=i?.call(this);r?.call(this,n),this.requestUpdate(t,c,s)},configurable:!0,enumerable:!0}}static getPropertyOptions(t){return this.elementProperties.get(t)??ut}static _$Ei(){if(this.hasOwnProperty(D("elementProperties")))return;const t=Wt(this);t.finalize(),t.l!==void 0&&(this.l=[...t.l]),this.elementProperties=new Map(t.elementProperties)}static finalize(){if(this.hasOwnProperty(D("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(D("properties"))){const e=this.properties,s=[...Vt(e),...Ft(e)];for(const i of s)this.createProperty(i,e[i])}const t=this[Symbol.metadata];if(t!==null){const e=litPropertyMetadata.get(t);if(e!==void 0)for(const[s,i]of e)this.elementProperties.set(s,i)}this._$Eh=new Map;for(const[e,s]of this.elementProperties){const i=this._$Eu(e,s);i!==void 0&&this._$Eh.set(i,e)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(t){const e=[];if(Array.isArray(t)){const s=new Set(t.flat(1/0).reverse());for(const i of s)e.unshift(dt(i))}else t!==void 0&&e.push(dt(t));return e}static _$Eu(t,e){const s=e.attribute;return s===!1?void 0:typeof s=="string"?s:typeof t=="string"?t.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(t=>this.enableUpdating=t),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(t=>t(this))}addController(t){(this._$EO??=new Set).add(t),this.renderRoot!==void 0&&this.isConnected&&t.hostConnected?.()}removeController(t){this._$EO?.delete(t)}_$E_(){const t=new Map,e=this.constructor.elementProperties;for(const s of e.keys())this.hasOwnProperty(s)&&(t.set(s,this[s]),delete this[s]);t.size>0&&(this._$Ep=t)}createRenderRoot(){const t=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return Rt(t,this.constructor.elementStyles),t}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(t=>t.hostConnected?.())}enableUpdating(t){}disconnectedCallback(){this._$EO?.forEach(t=>t.hostDisconnected?.())}attributeChangedCallback(t,e,s){this._$AK(t,s)}_$ET(t,e){const s=this.constructor.elementProperties.get(t),i=this.constructor._$Eu(t,s);if(i!==void 0&&s.reflect===!0){const r=(s.converter?.toAttribute!==void 0?s.converter:W).toAttribute(e,s.type);this._$Em=t,r==null?this.removeAttribute(i):this.setAttribute(i,r),this._$Em=null}}_$AK(t,e){const s=this.constructor,i=s._$Eh.get(t);if(i!==void 0&&this._$Em!==i){const r=s.getPropertyOptions(i),n=typeof r.converter=="function"?{fromAttribute:r.converter}:r.converter?.fromAttribute!==void 0?r.converter:W;this._$Em=i,this[i]=n.fromAttribute(e,r.type)??this._$Ej?.get(i)??null,this._$Em=null}}requestUpdate(t,e,s){if(t!==void 0){const i=this.constructor,r=this[t];if(s??=i.getPropertyOptions(t),!((s.hasChanged??st)(r,e)||s.useDefault&&s.reflect&&r===this._$Ej?.get(t)&&!this.hasAttribute(i._$Eu(t,s))))return;this.C(t,e,s)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(t,e,{useDefault:s,reflect:i,wrapped:r},n){s&&!(this._$Ej??=new Map).has(t)&&(this._$Ej.set(t,n??e??this[t]),r!==!0||n!==void 0)||(this._$AL.has(t)||(this.hasUpdated||s||(e=void 0),this._$AL.set(t,e)),i===!0&&this._$Em!==t&&(this._$Eq??=new Set).add(t))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(e){Promise.reject(e)}const t=this.scheduleUpdate();return t!=null&&await t,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(const[i,r]of this._$Ep)this[i]=r;this._$Ep=void 0}const s=this.constructor.elementProperties;if(s.size>0)for(const[i,r]of s){const{wrapped:n}=r,c=this[i];n!==!0||this._$AL.has(i)||c===void 0||this.C(i,void 0,r,c)}}let t=!1;const e=this._$AL;try{t=this.shouldUpdate(e),t?(this.willUpdate(e),this._$EO?.forEach(s=>s.hostUpdate?.()),this.update(e)):this._$EM()}catch(s){throw t=!1,this._$EM(),s}t&&this._$AE(e)}willUpdate(t){}_$AE(t){this._$EO?.forEach(e=>e.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(t)),this.updated(t)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(t){return!0}update(t){this._$Eq&&=this._$Eq.forEach(e=>this._$ET(e,this[e])),this._$EM()}updated(t){}firstUpdated(t){}};P.elementStyles=[],P.shadowRootOptions={mode:"open"},P[D("elementProperties")]=new Map,P[D("finalized")]=new Map,zt?.({ReactiveElement:P}),(q.reactiveElementVersions??=[]).push("2.1.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const it=globalThis,G=it.trustedTypes,ft=G?G.createPolicy("lit-html",{createHTML:o=>o}):void 0,_t="$lit$",b=`lit$${Math.random().toFixed(9).slice(2)}$`,St="?"+b,qt=`<${St}>`,A=document,U=()=>A.createComment(""),L=o=>o===null||typeof o!="object"&&typeof o!="function",ot=Array.isArray,Jt=o=>ot(o)||typeof o?.[Symbol.iterator]=="function",X=`[ 	
\f\r]`,T=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,mt=/-->/g,gt=/>/g,_=RegExp(`>|${X}(?:([^\\s"'>=/]+)(${X}*=${X}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),yt=/'/g,vt=/"/g,At=/^(?:script|style|textarea|title)$/i,Ct=o=>(t,...e)=>({_$litType$:o,strings:t,values:e}),v=Ct(1),Z=Ct(2),x=Symbol.for("lit-noChange"),m=Symbol.for("lit-nothing"),$t=new WeakMap,S=A.createTreeWalker(A,129);function Et(o,t){if(!ot(o)||!o.hasOwnProperty("raw"))throw Error("invalid template strings array");return ft!==void 0?ft.createHTML(t):t}const Kt=(o,t)=>{const e=o.length-1,s=[];let i,r=t===2?"<svg>":t===3?"<math>":"",n=T;for(let c=0;c<e;c++){const a=o[c];let h,p,l=-1,d=0;for(;d<a.length&&(n.lastIndex=d,p=n.exec(a),p!==null);)d=n.lastIndex,n===T?p[1]==="!--"?n=mt:p[1]!==void 0?n=gt:p[2]!==void 0?(At.test(p[2])&&(i=RegExp("</"+p[2],"g")),n=_):p[3]!==void 0&&(n=_):n===_?p[0]===">"?(n=i??T,l=-1):p[1]===void 0?l=-2:(l=n.lastIndex-p[2].length,h=p[1],n=p[3]===void 0?_:p[3]==='"'?vt:yt):n===vt||n===yt?n=_:n===mt||n===gt?n=T:(n=_,i=void 0);const u=n===_&&o[c+1].startsWith("/>")?" ":"";r+=n===T?a+qt:l>=0?(s.push(h),a.slice(0,l)+_t+a.slice(l)+b+u):a+b+(l===-2?c:u)}return[Et(o,r+(o[e]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),s]};class N{constructor({strings:t,_$litType$:e},s){let i;this.parts=[];let r=0,n=0;const c=t.length-1,a=this.parts,[h,p]=Kt(t,e);if(this.el=N.createElement(h,s),S.currentNode=this.el.content,e===2||e===3){const l=this.el.content.firstChild;l.replaceWith(...l.childNodes)}for(;(i=S.nextNode())!==null&&a.length<c;){if(i.nodeType===1){if(i.hasAttributes())for(const l of i.getAttributeNames())if(l.endsWith(_t)){const d=p[n++],u=i.getAttribute(l).split(b),H=/([.?@])?(.*)/.exec(d);a.push({type:1,index:r,name:H[2],strings:u,ctor:H[1]==="."?Zt:H[1]==="?"?Yt:H[1]==="@"?Qt:J}),i.removeAttribute(l)}else l.startsWith(b)&&(a.push({type:6,index:r}),i.removeAttribute(l));if(At.test(i.tagName)){const l=i.textContent.split(b),d=l.length-1;if(d>0){i.textContent=G?G.emptyScript:"";for(let u=0;u<d;u++)i.append(l[u],U()),S.nextNode(),a.push({type:2,index:++r});i.append(l[d],U())}}}else if(i.nodeType===8)if(i.data===St)a.push({type:2,index:r});else{let l=-1;for(;(l=i.data.indexOf(b,l+1))!==-1;)a.push({type:7,index:r}),l+=b.length-1}r++}}static createElement(t,e){const s=A.createElement("template");return s.innerHTML=t,s}}function M(o,t,e=o,s){if(t===x)return t;let i=s!==void 0?e._$Co?.[s]:e._$Cl;const r=L(t)?void 0:t._$litDirective$;return i?.constructor!==r&&(i?._$AO?.(!1),r===void 0?i=void 0:(i=new r(o),i._$AT(o,e,s)),s!==void 0?(e._$Co??=[])[s]=i:e._$Cl=i),i!==void 0&&(t=M(o,i._$AS(o,t.values),i,s)),t}class Xt{constructor(t,e){this._$AV=[],this._$AN=void 0,this._$AD=t,this._$AM=e}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(t){const{el:{content:e},parts:s}=this._$AD,i=(t?.creationScope??A).importNode(e,!0);S.currentNode=i;let r=S.nextNode(),n=0,c=0,a=s[0];for(;a!==void 0;){if(n===a.index){let h;a.type===2?h=new B(r,r.nextSibling,this,t):a.type===1?h=new a.ctor(r,a.name,a.strings,this,t):a.type===6&&(h=new te(r,this,t)),this._$AV.push(h),a=s[++c]}n!==a?.index&&(r=S.nextNode(),n++)}return S.currentNode=A,i}p(t){let e=0;for(const s of this._$AV)s!==void 0&&(s.strings!==void 0?(s._$AI(t,s,e),e+=s.strings.length-2):s._$AI(t[e])),e++}}class B{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(t,e,s,i){this.type=2,this._$AH=m,this._$AN=void 0,this._$AA=t,this._$AB=e,this._$AM=s,this.options=i,this._$Cv=i?.isConnected??!0}get parentNode(){let t=this._$AA.parentNode;const e=this._$AM;return e!==void 0&&t?.nodeType===11&&(t=e.parentNode),t}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(t,e=this){t=M(this,t,e),L(t)?t===m||t==null||t===""?(this._$AH!==m&&this._$AR(),this._$AH=m):t!==this._$AH&&t!==x&&this._(t):t._$litType$!==void 0?this.$(t):t.nodeType!==void 0?this.T(t):Jt(t)?this.k(t):this._(t)}O(t){return this._$AA.parentNode.insertBefore(t,this._$AB)}T(t){this._$AH!==t&&(this._$AR(),this._$AH=this.O(t))}_(t){this._$AH!==m&&L(this._$AH)?this._$AA.nextSibling.data=t:this.T(A.createTextNode(t)),this._$AH=t}$(t){const{values:e,_$litType$:s}=t,i=typeof s=="number"?this._$AC(t):(s.el===void 0&&(s.el=N.createElement(Et(s.h,s.h[0]),this.options)),s);if(this._$AH?._$AD===i)this._$AH.p(e);else{const r=new Xt(i,this),n=r.u(this.options);r.p(e),this.T(n),this._$AH=r}}_$AC(t){let e=$t.get(t.strings);return e===void 0&&$t.set(t.strings,e=new N(t)),e}k(t){ot(this._$AH)||(this._$AH=[],this._$AR());const e=this._$AH;let s,i=0;for(const r of t)i===e.length?e.push(s=new B(this.O(U()),this.O(U()),this,this.options)):s=e[i],s._$AI(r),i++;i<e.length&&(this._$AR(s&&s._$AB.nextSibling,i),e.length=i)}_$AR(t=this._$AA.nextSibling,e){for(this._$AP?.(!1,!0,e);t&&t!==this._$AB;){const s=t.nextSibling;t.remove(),t=s}}setConnected(t){this._$AM===void 0&&(this._$Cv=t,this._$AP?.(t))}}class J{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(t,e,s,i,r){this.type=1,this._$AH=m,this._$AN=void 0,this.element=t,this.name=e,this._$AM=i,this.options=r,s.length>2||s[0]!==""||s[1]!==""?(this._$AH=Array(s.length-1).fill(new String),this.strings=s):this._$AH=m}_$AI(t,e=this,s,i){const r=this.strings;let n=!1;if(r===void 0)t=M(this,t,e,0),n=!L(t)||t!==this._$AH&&t!==x,n&&(this._$AH=t);else{const c=t;let a,h;for(t=r[0],a=0;a<r.length-1;a++)h=M(this,c[s+a],e,a),h===x&&(h=this._$AH[a]),n||=!L(h)||h!==this._$AH[a],h===m?t=m:t!==m&&(t+=(h??"")+r[a+1]),this._$AH[a]=h}n&&!i&&this.j(t)}j(t){t===m?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,t??"")}}class Zt extends J{constructor(){super(...arguments),this.type=3}j(t){this.element[this.name]=t===m?void 0:t}}class Yt extends J{constructor(){super(...arguments),this.type=4}j(t){this.element.toggleAttribute(this.name,!!t&&t!==m)}}class Qt extends J{constructor(t,e,s,i,r){super(t,e,s,i,r),this.type=5}_$AI(t,e=this){if((t=M(this,t,e,0)??m)===x)return;const s=this._$AH,i=t===m&&s!==m||t.capture!==s.capture||t.once!==s.once||t.passive!==s.passive,r=t!==m&&(s===m||i);i&&this.element.removeEventListener(this.name,this,s),r&&this.element.addEventListener(this.name,this,t),this._$AH=t}handleEvent(t){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,t):this._$AH.handleEvent(t)}}class te{constructor(t,e,s){this.element=t,this.type=6,this._$AN=void 0,this._$AM=e,this.options=s}get _$AU(){return this._$AM._$AU}_$AI(t){M(this,t)}}const ee=it.litHtmlPolyfillSupport;ee?.(N,B),(it.litHtmlVersions??=[]).push("3.3.0");const se=(o,t,e)=>{const s=e?.renderBefore??t;let i=s._$litPart$;if(i===void 0){const r=e?.renderBefore??null;s._$litPart$=i=new B(t.insertBefore(U(),r),r,void 0,e??{})}return i._$AI(o),i};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const rt=globalThis;let w=class extends P{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){const t=super.createRenderRoot();return this.renderOptions.renderBefore??=t.firstChild,t}update(t){const e=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(t),this._$Do=se(e,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return x}};w._$litElement$=!0,w.finalized=!0,rt.litElementHydrateSupport?.({LitElement:w});const ie=rt.litElementPolyfillSupport;ie?.({LitElement:w});(rt.litElementVersions??=[]).push("4.2.0");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const j=o=>(t,e)=>{e!==void 0?e.addInitializer(()=>{customElements.define(o,t)}):customElements.define(o,t)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const oe={attribute:!0,type:String,converter:W,reflect:!1,hasChanged:st},re=(o=oe,t,e)=>{const{kind:s,metadata:i}=e;let r=globalThis.litPropertyMetadata.get(i);if(r===void 0&&globalThis.litPropertyMetadata.set(i,r=new Map),s==="setter"&&((o=Object.create(o)).wrapped=!0),r.set(e.name,o),s==="accessor"){const{name:n}=e;return{set(c){const a=t.get.call(this);t.set.call(this,c),this.requestUpdate(n,a,o)},init(c){return c!==void 0&&this.C(n,void 0,o,c),c}}}if(s==="setter"){const{name:n}=e;return function(c){const a=this[n];t.call(this,c),this.requestUpdate(n,a,o)}}throw Error("Unsupported decorator location: "+s)};function f(o){return(t,e)=>typeof e=="object"?re(o,t,e):((s,i,r)=>{const n=i.hasOwnProperty(r);return i.constructor.createProperty(r,s),n?Object.getOwnPropertyDescriptor(i,r):void 0})(o,t,e)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function nt(o){return f({...o,state:!0,attribute:!1})}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const ne=(o,t,e)=>(e.configurable=!0,e.enumerable=!0,Reflect.decorate&&typeof t!="object"&&Object.defineProperty(o,t,e),e);/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function Pt(o,t){return(e,s,i)=>{const r=n=>n.renderRoot?.querySelector(o)??null;return ne(e,s,{get(){return r(this)}})}}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Mt={ATTRIBUTE:1},kt=o=>(...t)=>({_$litDirective$:o,values:t});let It=class{constructor(t){}get _$AU(){return this._$AM._$AU}_$AT(t,e,s){this._$Ct=t,this._$AM=e,this._$Ci=s}_$AS(t,e){return this.update(t,e)}update(t,e){return this.render(...e)}};/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Tt="important",ae=" !"+Tt,Q=kt(class extends It{constructor(o){if(super(o),o.type!==Mt.ATTRIBUTE||o.name!=="style"||o.strings?.length>2)throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.")}render(o){return Object.keys(o).reduce((t,e)=>{const s=o[e];return s==null?t:t+`${e=e.includes("-")?e:e.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g,"-$&").toLowerCase()}:${s};`},"")}update(o,[t]){const{style:e}=o.element;if(this.ft===void 0)return this.ft=new Set(Object.keys(t)),this.render(t);for(const s of this.ft)t[s]==null&&(this.ft.delete(s),s.includes("-")?e.removeProperty(s):e[s]=null);for(const s in t){const i=t[s];if(i!=null){this.ft.add(s);const r=typeof i=="string"&&i.endsWith(ae);s.includes("-")||r?e.setProperty(s,r?i.slice(0,-11):i,r?Tt:""):e[s]=i}}return x}});/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/function Ot(o,t){let e=-1/0,s;return(...i)=>{const r=Date.now();return r-e>=t&&(s=o(...i),e=r),s}}/**
 * @license
 * Copyright 2018 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Dt=kt(class extends It{constructor(o){if(super(o),o.type!==Mt.ATTRIBUTE||o.name!=="class"||o.strings?.length>2)throw Error("`classMap()` can only be used in the `class` attribute and must be the only part in the attribute.")}render(o){return" "+Object.keys(o).filter(t=>o[t]).join(" ")+" "}update(o,[t]){if(this.st===void 0){this.st=new Set,o.strings!==void 0&&(this.nt=new Set(o.strings.join(" ").split(/\s/).filter(s=>s!=="")));for(const s in t)t[s]&&!this.nt?.has(s)&&this.st.add(s);return this.render(t)}const e=o.element.classList;for(const s of this.st)s in t||(e.remove(s),this.st.delete(s));for(const s in t){const i=!!t[s];i===this.st.has(s)||this.nt?.has(s)||(i?(e.add(s),this.st.add(s)):(e.remove(s),this.st.delete(s)))}return x}});var le=Object.defineProperty,ce=Object.getOwnPropertyDescriptor,K=(o,t,e,s)=>{for(var i=s>1?void 0:s?ce(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&le(t,e,i),i};const wt=1,he=2,de=1;let k=class extends w{constructor(){super(),this.value=0,this.color="#000",this.audioLevel=0,this.dragStartPos=0,this.dragStartValue=0,this.handlePointerDown=this.handlePointerDown.bind(this),this.handlePointerMove=this.handlePointerMove.bind(this),this.handlePointerUp=this.handlePointerUp.bind(this)}handlePointerDown(o){o.preventDefault(),this.dragStartPos=o.clientY,this.dragStartValue=this.value,document.body.classList.add("dragging"),window.addEventListener("pointermove",this.handlePointerMove),window.addEventListener("pointerup",this.handlePointerUp)}handlePointerMove(o){const t=this.dragStartPos-o.clientY;this.value=this.dragStartValue+t*.01,this.value=Math.max(0,Math.min(2,this.value)),this.dispatchEvent(new CustomEvent("input",{detail:this.value}))}handlePointerUp(){window.removeEventListener("pointermove",this.handlePointerMove),window.removeEventListener("pointerup",this.handlePointerUp),document.body.classList.remove("dragging")}handleWheel(o){const t=o.deltaY;this.value=this.value+t*-.0025,this.value=Math.max(0,Math.min(2,this.value)),this.dispatchEvent(new CustomEvent("input",{detail:this.value}))}describeArc(o,t,e,s,i){const r=o+i*Math.cos(e),n=t+i*Math.sin(e),c=o+i*Math.cos(s),a=t+i*Math.sin(s),h=s-e<=Math.PI?"0":"1";return`M ${r} ${n}A ${i} ${i} 0 ${h} 1 ${c} ${a}`}render(){const o=Math.PI*2*.75,t=-o/2-Math.PI/2,e=o/2-Math.PI/2,s=t+this.value/2*(e-t),i=Q({transform:`translate(40px, 40px) rotate(${s}rad)`});let r=this.value/2*(he-wt);r+=wt,r+=this.audioLevel*de;const n=Q({display:this.value>0?"block":"none",background:this.color,transform:`scale(${r})`});return v`
      <div id="halo" style=${n}></div>
      <!-- Static SVG elements -->
      ${this.renderStaticSvg()}
      <!-- SVG elements that move, separated to limit redraws -->
      <svg
        viewBox="0 0 80 80"
        @pointerdown=${this.handlePointerDown}
        @wheel=${this.handleWheel}>
        <g style=${i}>
          <circle cx="14" cy="0" r="2" fill="#000" />
        </g>
        <path
          d=${this.describeArc(40,40,t,e,34.5)}
          fill="none"
          stroke="#0003"
          stroke-width="3"
          stroke-linecap="round" />
        <path
          d=${this.describeArc(40,40,t,s,34.5)}
          fill="none"
          stroke="#fff"
          stroke-width="3"
          stroke-linecap="round" />
      </svg>
    `}renderStaticSvg(){return v`<svg viewBox="0 0 80 80">
        <ellipse
          opacity="0.4"
          cx="40"
          cy="40"
          rx="40"
          ry="40"
          fill="url(#f1)" />
        <g filter="url(#f2)">
          <ellipse cx="40" cy="40" rx="29" ry="29" fill="url(#f3)" />
        </g>
        <g filter="url(#f4)">
          <circle cx="40" cy="40" r="20.6667" fill="url(#f5)" />
        </g>
        <circle cx="40" cy="40" r="18" fill="url(#f6)" />
        <defs>
          <filter
            id="f2"
            x="8.33301"
            y="10.0488"
            width="63.333"
            height="64"
            filterUnits="userSpaceOnUse"
            color-interpolation-filters="sRGB">
            <feFlood flood-opacity="0" result="BackgroundImageFix" />
            <feColorMatrix
              in="SourceAlpha"
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
              result="hardAlpha" />
            <feOffset dy="2" />
            <feGaussianBlur stdDeviation="1.5" />
            <feComposite in2="hardAlpha" operator="out" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
            <feBlend mode="normal" in2="BackgroundImageFix" result="shadow1" />
            <feBlend
              mode="normal"
              in="SourceGraphic"
              in2="shadow1"
              result="shape" />
          </filter>
          <filter
            id="f4"
            x="11.333"
            y="19.0488"
            width="57.333"
            height="59.334"
            filterUnits="userSpaceOnUse"
            color-interpolation-filters="sRGB">
            <feFlood flood-opacity="0" result="BackgroundImageFix" />
            <feColorMatrix
              in="SourceAlpha"
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
              result="hardAlpha" />
            <feOffset dy="10" />
            <feGaussianBlur stdDeviation="4" />
            <feComposite in2="hardAlpha" operator="out" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
            <feBlend mode="normal" in2="BackgroundImageFix" result="shadow1" />
            <feColorMatrix
              in="SourceAlpha"
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
              result="hardAlpha" />
            <feMorphology
              radius="5"
              operator="erode"
              in="SourceAlpha"
              result="shadow2" />
            <feOffset dy="8" />
            <feGaussianBlur stdDeviation="3" />
            <feComposite in2="hardAlpha" operator="out" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
            <feBlend mode="normal" in2="shadow1" result="shadow2" />
            <feBlend
              mode="normal"
              in="SourceGraphic"
              in2="shadow2"
              result="shape" />
          </filter>
          <linearGradient
            id="f1"
            x1="40"
            y1="0"
            x2="40"
            y2="80"
            gradientUnits="userSpaceOnUse">
            <stop stop-opacity="0.5" />
            <stop offset="1" stop-color="white" stop-opacity="0.3" />
          </linearGradient>
          <radialGradient
            id="f3"
            cx="0"
            cy="0"
            r="1"
            gradientUnits="userSpaceOnUse"
            gradientTransform="translate(40 40) rotate(90) scale(29 29)">
            <stop offset="0.6" stop-color="white" />
            <stop offset="1" stop-color="white" stop-opacity="0.7" />
          </radialGradient>
          <linearGradient
            id="f5"
            x1="40"
            y1="19.0488"
            x2="40"
            y2="60.3822"
            gradientUnits="userSpaceOnUse">
            <stop stop-color="white" />
            <stop offset="1" stop-color="#F2F2F2" />
          </linearGradient>
          <linearGradient
            id="f6"
            x1="40"
            y1="21.7148"
            x2="40"
            y2="57.7148"
            gradientUnits="userSpaceOnUse">
            <stop stop-color="#EBEBEB" />
            <stop offset="1" stop-color="white" />
          </linearGradient>
        </defs>
      </svg>`}};k.styles=R`
    :host {
      cursor: grab;
      position: relative;
      width: 100%;
      aspect-ratio: 1;
      flex-shrink: 0;
      touch-action: none;
    }
    svg {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
    }
    #halo {
      position: absolute;
      z-index: -1;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      mix-blend-mode: lighten;
      transform: scale(2);
      will-change: transform;
    }
  `;K([f({type:Number})],k.prototype,"value",2);K([f({type:String})],k.prototype,"color",2);K([f({type:Number})],k.prototype,"audioLevel",2);k=K([j("weight-knob")],k);var pe=Object.defineProperty,ue=Object.getOwnPropertyDescriptor,y=(o,t,e,s)=>{for(var i=s>1?void 0:s?ue(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&pe(t,e,i),i};let g=class extends w{constructor(){super(...arguments),this.promptId="",this.text="",this.weight=0,this.color="",this.filtered=!1,this.cc=0,this.channel=0,this.learnMode=!1,this.showCC=!1,this.midiDispatcher=null,this.audioLevel=0}connectedCallback(){super.connectedCallback(),this.midiDispatcher?.addEventListener("cc-message",o=>{const t=o,{channel:e,cc:s,value:i}=t.detail;this.learnMode?(this.cc=s,this.channel=e,this.learnMode=!1,this.dispatchPromptChange()):s===this.cc&&(this.weight=i/127*2,this.dispatchPromptChange())})}firstUpdated(){this.textInput.setAttribute("contenteditable","plaintext-only"),this.textInput.textContent=this.text,this.lastValidText=this.text}update(o){o.has("showCC")&&!this.showCC&&(this.learnMode=!1),o.has("text")&&this.textInput&&(this.textInput.textContent=this.text),super.update(o)}dispatchPromptChange(){this.dispatchEvent(new CustomEvent("prompt-changed",{detail:{promptId:this.promptId,text:this.text,weight:this.weight,cc:this.cc,color:this.color}}))}onKeyDown(o){o.key==="Enter"&&(o.preventDefault(),this.textInput.blur()),o.key==="Escape"&&(o.preventDefault(),this.resetText(),this.textInput.blur())}resetText(){this.text=this.lastValidText,this.textInput.textContent=this.lastValidText}async updateText(){const o=this.textInput.textContent?.trim();o?(this.text=o,this.lastValidText=o):this.resetText(),this.dispatchPromptChange(),this.textInput.scrollLeft=0}onFocus(){const o=window.getSelection();if(!o)return;const t=document.createRange();t.selectNodeContents(this.textInput),o.removeAllRanges(),o.addRange(t)}updateWeight(){this.weight=this.weightInput.value,this.dispatchPromptChange()}toggleLearnMode(){this.learnMode=!this.learnMode}render(){const o=Dt({prompt:!0,"learn-mode":this.learnMode,"show-cc":this.showCC});return v`<div class=${o}>
      <weight-knob
        id="weight"
        value=${this.weight}
        color=${this.filtered?"#888":this.color}
        audioLevel=${this.filtered?0:this.audioLevel}
        @input=${this.updateWeight}></weight-knob>
      <span
        id="text"
        spellcheck="false"
        @focus=${this.onFocus}
        @keydown=${this.onKeyDown}
        @blur=${this.updateText}></span>
      <div id="midi" @click=${this.toggleLearnMode}>
        ${this.learnMode?"Learn":`CC:${this.cc}`}
      </div>
    </div>`}};g.styles=R`
    .prompt {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    weight-knob {
      width: 70%;
      flex-shrink: 0;
    }
    #midi {
      font-family: monospace;
      text-align: center;
      font-size: 1.5vmin;
      border: 0.2vmin solid #fff;
      border-radius: 0.5vmin;
      padding: 2px 5px;
      color: #fff;
      background: #0006;
      cursor: pointer;
      visibility: hidden;
      user-select: none;
      margin-top: 0.75vmin;
      .learn-mode & {
        color: orange;
        border-color: orange;
      }
      .show-cc & {
        visibility: visible;
      }
    }
    #text {
      font-weight: 500;
      font-size: 1.8vmin;
      max-width: 17vmin;
      min-width: 2vmin;
      padding: 0.1em 0.3em;
      margin-top: 0.5vmin;
      flex-shrink: 0;
      border-radius: 0.25vmin;
      text-align: center;
      white-space: pre;
      overflow: hidden;
      border: none;
      outline: none;
      -webkit-font-smoothing: antialiased;
      background: #000;
      color: #fff;
      &:not(:focus) {
        text-overflow: ellipsis;
      }
    }
    :host([filtered]) {
      weight-knob { 
        opacity: 0.5;
      }
      #text {
        background: #da2000;
        z-index: 1;
      }
    }
    @media only screen and (max-width: 600px) {
      #text {
        font-size: 2.3vmin;
      }
      weight-knob {
        width: 60%;
      }
    }
  `;y([f({type:String})],g.prototype,"promptId",2);y([f({type:String})],g.prototype,"text",2);y([f({type:Number})],g.prototype,"weight",2);y([f({type:String})],g.prototype,"color",2);y([f({type:Boolean,reflect:!0})],g.prototype,"filtered",2);y([f({type:Number})],g.prototype,"cc",2);y([f({type:Number})],g.prototype,"channel",2);y([f({type:Boolean})],g.prototype,"learnMode",2);y([f({type:Boolean})],g.prototype,"showCC",2);y([Pt("weight-knob")],g.prototype,"weightInput",2);y([Pt("#text")],g.prototype,"textInput",2);y([f({type:Object})],g.prototype,"midiDispatcher",2);y([f({type:Number})],g.prototype,"audioLevel",2);g=y([j("prompt-controller")],g);var fe=Object.defineProperty,me=Object.getOwnPropertyDescriptor,Ut=(o,t,e,s)=>{for(var i=s>1?void 0:s?me(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&fe(t,e,i),i};let z=class extends w{constructor(){super(...arguments),this.playbackState="stopped"}renderSvg(){return v` <svg
      width="140"
      height="140"
      viewBox="0 -10 140 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg">
      <rect
        x="22"
        y="6"
        width="96"
        height="96"
        rx="48"
        fill="black"
        fill-opacity="0.05" />
      <rect
        x="23.5"
        y="7.5"
        width="93"
        height="93"
        rx="46.5"
        stroke="black"
        stroke-opacity="0.3"
        stroke-width="3" />
      <g filter="url(#filter0_ddi_1048_7373)">
        <rect
          x="25"
          y="9"
          width="90"
          height="90"
          rx="45"
          fill="white"
          fill-opacity="0.05"
          shape-rendering="crispEdges" />
      </g>
      ${this.renderIcon()}
      <defs>
        <filter
          id="filter0_ddi_1048_7373"
          x="0"
          y="0"
          width="140"
          height="140"
          filterUnits="userSpaceOnUse"
          color-interpolation-filters="sRGB">
          <feFlood flood-opacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="2" />
          <feGaussianBlur stdDeviation="4" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="BackgroundImageFix"
            result="effect1_dropShadow_1048_7373" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="16" />
          <feGaussianBlur stdDeviation="12.5" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="effect1_dropShadow_1048_7373"
            result="effect2_dropShadow_1048_7373" />
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="effect2_dropShadow_1048_7373"
            result="shape" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="3" />
          <feGaussianBlur stdDeviation="1.5" />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.05 0" />
          <feBlend
            mode="normal"
            in2="shape"
            result="effect3_innerShadow_1048_7373" />
        </filter>
      </defs>
    </svg>`}renderPause(){return Z`<path
      d="M75.0037 69V39H83.7537V69H75.0037ZM56.2537 69V39H65.0037V69H56.2537Z"
      fill="#FEFEFE"
    />`}renderPlay(){return Z`<path d="M60 71.5V36.5L87.5 54L60 71.5Z" fill="#FEFEFE" />`}renderLoading(){return Z`<path shape-rendering="crispEdges" class="loader" d="M70,74.2L70,74.2c-10.7,0-19.5-8.7-19.5-19.5l0,0c0-10.7,8.7-19.5,19.5-19.5
            l0,0c10.7,0,19.5,8.7,19.5,19.5l0,0"/>`}renderIcon(){return this.playbackState==="playing"?this.renderPause():this.playbackState==="loading"?this.renderLoading():this.renderPlay()}render(){return v`${this.renderSvg()}<div class="hitbox"></div>`}};z.styles=R`
    :host {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    :host(:hover) svg {
      transform: scale(1.2);
    }
    svg {
      width: 100%;
      height: 100%;
      transition: transform 0.5s cubic-bezier(0.25, 1.56, 0.32, 0.99);
    }
    .hitbox {
      pointer-events: all;
      position: absolute;
      width: 65%;
      aspect-ratio: 1;
      top: 9%;
      border-radius: 50%;
      cursor: pointer;
    }
    .loader {
      stroke: #ffffff;
      stroke-width: 3;
      stroke-linecap: round;
      animation: spin linear 1s infinite;
      transform-origin: center;
      transform-box: fill-box;
    }
    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(359deg); }
    }
  `;Ut([f({type:String})],z.prototype,"playbackState",2);z=Ut([j("play-pause-button")],z);/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/class ge extends EventTarget{constructor(){super(...arguments),this.access=null,this.activeMidiInputId=null}async getMidiAccess(){if(this.access)return[...this.access.inputs.keys()];if(!navigator.requestMIDIAccess)throw new Error("Your browser does not support the Web MIDI API. For a list of compatible browsers, see https://caniuse.com/midi");if(this.access=await navigator.requestMIDIAccess({sysex:!1}).catch(e=>e),this.access===null)throw new Error("Unable to acquire MIDI access.");const t=[...this.access.inputs.keys()];t.length>0&&this.activeMidiInputId===null&&(this.activeMidiInputId=t[0]);for(const e of this.access.inputs.values())e.onmidimessage=s=>{if(e.id!==this.activeMidiInputId)return;const{data:i}=s;if(!i){console.error("MIDI message has no data");return}const r=i[0],n=r&15;if(!((r&240)===176))return;const h={cc:i[1],value:i[2],channel:n};this.dispatchEvent(new CustomEvent("cc-message",{detail:h}))};return t}getDeviceName(t){if(!this.access)return null;const e=this.access.inputs.get(t);return e?e.name:null}}var ye=Object.defineProperty,ve=Object.getOwnPropertyDescriptor,C=(o,t,e,s)=>{for(var i=s>1?void 0:s?ve(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&ye(t,e,i),i};let $=class extends w{constructor(o){super(),this.showMidi=!1,this.playbackState="stopped",this.audioLevel=0,this.midiInputIds=[],this.activeMidiInputId=null,this.filteredPrompts=new Set,this.makeBackground=Ot(()=>{const t=r=>Math.min(Math.max(r,0),1),i=[];return[...this.prompts.values()].forEach((r,n)=>{const c=t(r.weight/.5)*.6,a=Math.round(c*255).toString(16).padStart(2,"0"),h=r.weight/2,p=n%4/3,l=Math.floor(n/4)/3,d=`radial-gradient(circle at ${p*100}% ${l*100}%, ${r.color}${a} 0px, ${r.color}00 ${h*100}%)`;i.push(d)}),i.join(", ")},30),this.prompts=o,this.midiDispatcher=new ge}handlePromptChanged(o){const{promptId:t,text:e,weight:s,cc:i}=o.detail,r=this.prompts.get(t);if(!r){console.error("prompt not found",t);return}r.text=e,r.weight=s,r.cc=i;const n=new Map(this.prompts);n.set(t,r),this.prompts=n,this.requestUpdate(),this.dispatchEvent(new CustomEvent("prompts-changed",{detail:this.prompts}))}toggleShowMidi(){return this.setShowMidi(!this.showMidi)}async setShowMidi(o){if(this.showMidi=o,!!this.showMidi)try{const t=await this.midiDispatcher.getMidiAccess();this.midiInputIds=t,this.activeMidiInputId=this.midiDispatcher.activeMidiInputId}catch(t){this.showMidi=!1,this.dispatchEvent(new CustomEvent("error",{detail:t.message}))}}handleMidiInputChange(o){const e=o.target.value;this.activeMidiInputId=e,this.midiDispatcher.activeMidiInputId=e}playPause(){this.dispatchEvent(new CustomEvent("play-pause"))}addFilteredPrompt(o){this.filteredPrompts=new Set([...this.filteredPrompts,o])}render(){const o=Q({backgroundImage:this.makeBackground()});return v`<div id="background" style=${o}></div>
      <div id="buttons">
        <button
          @click=${this.toggleShowMidi}
          class=${this.showMidi?"active":""}
          >MIDI</button
        >
        <select
          @change=${this.handleMidiInputChange}
          .value=${this.activeMidiInputId||""}
          style=${this.showMidi?"":"visibility: hidden"}>
          ${this.midiInputIds.length>0?this.midiInputIds.map(t=>v`<option value=${t}>
                    ${this.midiDispatcher.getDeviceName(t)}
                  </option>`):v`<option value="">No devices found</option>`}
        </select>
      </div>
      <div id="grid">${this.renderPrompts()}</div>
      <play-pause-button .playbackState=${this.playbackState} @click=${this.playPause}></play-pause-button>`}renderPrompts(){return[...this.prompts.values()].map(o=>v`<prompt-controller
        promptId=${o.promptId}
        ?filtered=${this.filteredPrompts.has(o.text)}
        cc=${o.cc}
        text=${o.text}
        weight=${o.weight}
        color=${o.color}
        .midiDispatcher=${this.midiDispatcher}
        .showCC=${this.showMidi}
        audioLevel=${this.audioLevel}
        @prompt-changed=${this.handlePromptChanged}>
      </prompt-controller>`)}};$.styles=R`
    :host {
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      position: relative;
    }
    #background {
      will-change: background-image;
      position: absolute;
      height: 100%;
      width: 100%;
      z-index: -1;
      background: #111;
    }
    #grid {
      width: 80vmin;
      height: 80vmin;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 2.5vmin;
      margin-top: 8vmin;
    }
    prompt-controller {
      width: 100%;
    }
    play-pause-button {
      position: relative;
      width: 15vmin;
    }
    #buttons {
      position: absolute;
      top: 0;
      left: 0;
      padding: 5px;
      display: flex;
      gap: 5px;
    }
    button {
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      color: #fff;
      background: #0002;
      -webkit-font-smoothing: antialiased;
      border: 1.5px solid #fff;
      border-radius: 4px;
      user-select: none;
      padding: 3px 6px;
      &.active {
        background-color: #fff;
        color: #000;
      }
    }
    select {
      font: inherit;
      padding: 5px;
      background: #fff;
      color: #000;
      border-radius: 4px;
      border: none;
      outline: none;
      cursor: pointer;
    }
  `;C([f({type:Boolean})],$.prototype,"showMidi",2);C([f({type:String})],$.prototype,"playbackState",2);C([nt()],$.prototype,"audioLevel",2);C([nt()],$.prototype,"midiInputIds",2);C([nt()],$.prototype,"activeMidiInputId",2);C([f({type:Object})],$.prototype,"filteredPrompts",2);$=C([j("prompt-dj-midi")],$);var $e=Object.defineProperty,we=Object.getOwnPropertyDescriptor,at=(o,t,e,s)=>{for(var i=s>1?void 0:s?we(t,e):t,r=o.length-1,n;r>=0;r--)(n=o[r])&&(i=(s?n(t,e,i):n(i))||i);return s&&i&&$e(t,e,i),i};let I=class extends w{constructor(){super(...arguments),this.message="",this.showing=!1}renderMessageWithLinks(){const o=/(https?:\/\/[^\s]+)/g;return this.message.split(o).map((e,s)=>s%2===0?e:v`<a href=${e} target="_blank" rel="noopener">${e}</a>`)}render(){return v`<div class=${Dt({showing:this.showing,toast:!0})}>
      <div class="message">${this.renderMessageWithLinks()}</div>
      <button @click=${this.hide}>✕</button>
    </div>`}show(o){this.showing=!0,this.message=o}hide(){this.showing=!1}};I.styles=R`
    .toast {
      line-height: 1.6;
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      background-color: #000;
      color: white;
      padding: 15px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 15px;
      width: min(450px, 80vw);
      transition: transform 0.5s cubic-bezier(0.19, 1, 0.22, 1);
      border: 2px solid #fff;
      box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.5);
      text-wrap: pretty;
    }
    button {
      border-radius: 100px;
      aspect-ratio: 1;
      border: none;
      color: #000;
      cursor: pointer;
    }
    .toast:not(.showing) {
      transition-duration: 1s;
      transform: translate(-50%, -200%);
    }
    a {
      color: #acacac;
      text-decoration: underline;
    }
  `;at([f({type:String})],I.prototype,"message",2);at([f({type:Boolean})],I.prototype,"showing",2);I=at([j("toast-message")],I);/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/function be(o){const t=atob(o),e=t.length,s=new Uint8Array(e);for(let i=0;i<e;i++)s[i]=t.charCodeAt(i);return s}async function xe(o,t,e,s){const i=t.createBuffer(s,o.length/2/s,e),r=new Int16Array(o.buffer),n=r.length,c=new Float32Array(n);for(let a=0;a<n;a++)c[a]=r[a]/32768;for(let a=0;a<s;a++){const h=c.filter((p,l)=>l%s===a);i.copyToChannel(h,a)}return i}/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/class _e extends EventTarget{constructor(t,e){super(),this.session=null,this.sessionPromise=null,this.connectionError=!0,this.filteredPrompts=new Set,this.nextStartTime=0,this.bufferTime=2,this.extraDestination=null,this.playbackState="stopped",this.setWeightedPrompts=Ot(async s=>{if(this.prompts=s,this.activePrompts.length===0){this.dispatchEvent(new CustomEvent("error",{detail:"There needs to be one active prompt to play."})),this.pause();return}if(!this.session)return;const i=this.activePrompts.map(r=>({text:r.text,weight:r.weight}));try{await this.session.setWeightedPrompts({weightedPrompts:i})}catch(r){this.dispatchEvent(new CustomEvent("error",{detail:r.message})),this.pause()}},200),this.ai=t,this.model=e,this.prompts=new Map,this.audioContext=new AudioContext({sampleRate:48e3}),this.outputNode=this.audioContext.createGain()}getSession(){return this.sessionPromise||(this.sessionPromise=this.connect()),this.sessionPromise}async connect(){return this.sessionPromise=this.ai.live.music.connect({model:this.model,callbacks:{onmessage:async t=>{t.setupComplete&&(this.connectionError=!1),t.filteredPrompt&&(this.filteredPrompts=new Set([...this.filteredPrompts,t.filteredPrompt.text]),this.dispatchEvent(new CustomEvent("filtered-prompt",{detail:t.filteredPrompt}))),t.serverContent?.audioChunks&&await this.processAudioChunks(t.serverContent.audioChunks)},onerror:()=>{this.connectionError=!0,this.stop(),this.dispatchEvent(new CustomEvent("error",{detail:"Connection error, please restart audio."}))},onclose:()=>{this.connectionError=!0,this.stop(),this.dispatchEvent(new CustomEvent("error",{detail:"Connection error, please restart audio."}))}}}),this.sessionPromise}setPlaybackState(t){this.playbackState=t,this.dispatchEvent(new CustomEvent("playback-state-changed",{detail:t}))}async processAudioChunks(t){if(this.playbackState==="paused"||this.playbackState==="stopped")return;const e=await xe(be(t[0].data),this.audioContext,48e3,2),s=this.audioContext.createBufferSource();if(s.buffer=e,s.connect(this.outputNode),this.nextStartTime===0&&(this.nextStartTime=this.audioContext.currentTime+this.bufferTime,setTimeout(()=>{this.setPlaybackState("playing")},this.bufferTime*1e3)),this.nextStartTime<this.audioContext.currentTime){this.setPlaybackState("loading"),this.nextStartTime=0;return}s.start(this.nextStartTime),this.nextStartTime+=e.duration}get activePrompts(){return Array.from(this.prompts.values()).filter(t=>!this.filteredPrompts.has(t.text)&&t.weight!==0)}async play(){this.setPlaybackState("loading"),this.session=await this.getSession(),await this.setWeightedPrompts(this.prompts),this.audioContext.resume(),this.session.play(),this.outputNode.connect(this.audioContext.destination),this.extraDestination&&this.outputNode.connect(this.extraDestination),this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(1,this.audioContext.currentTime+.1)}pause(){this.session&&this.session.pause(),this.setPlaybackState("paused"),this.outputNode.gain.setValueAtTime(1,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(0,this.audioContext.currentTime+.1),this.nextStartTime=0,this.outputNode=this.audioContext.createGain()}stop(){this.session&&this.session.stop(),this.setPlaybackState("stopped"),this.outputNode.gain.setValueAtTime(0,this.audioContext.currentTime),this.outputNode.gain.linearRampToValueAtTime(1,this.audioContext.currentTime+.1),this.nextStartTime=0,this.session=null,this.sessionPromise=null}async playPause(){switch(this.playbackState){case"playing":return this.pause();case"paused":case"stopped":return this.play();case"loading":return this.stop()}}}/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/class Se extends EventTarget{constructor(t){super(),this.rafId=null,this.start=this.loop,this.node=t.createAnalyser(),this.node.smoothingTimeConstant=0,this.freqData=new Uint8Array(this.node.frequencyBinCount),this.loop=this.loop.bind(this)}getCurrentLevel(){return this.node.getByteFrequencyData(this.freqData),this.freqData.reduce((e,s)=>e+s,0)/this.freqData.length/255}loop(){this.rafId=requestAnimationFrame(this.loop);const t=this.getCurrentLevel();this.dispatchEvent(new CustomEvent("audio-level-changed",{detail:t}))}stop(){this.rafId&&cancelAnimationFrame(this.rafId)}}/**
 * @fileoverview Control real time music with a MIDI controller
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */const Ae=new Lt({apiKey:"server-side",apiVersion:"v1alpha"}),Ce="lyria-realtime-exp";function Ee(){const o=Pe(),t=new $(o);document.body.appendChild(t);const e=new I;document.body.appendChild(e);const s=new _e(Ae,Ce);s.setWeightedPrompts(o);const i=new Se(s.audioContext);s.extraDestination=i.node,t.addEventListener("prompts-changed",n=>{const a=n.detail;s.setWeightedPrompts(a)}),t.addEventListener("play-pause",()=>{s.playPause()}),s.addEventListener("playback-state-changed",n=>{const a=n.detail;t.playbackState=a,a==="playing"?i.start():i.stop()}),s.addEventListener("filtered-prompt",n=>{const a=n.detail;e.show(a.filteredReason),t.addFilteredPrompt(a.text)});const r=n=>{const a=n.detail;e.show(a)};s.addEventListener("error",r),t.addEventListener("error",r),i.addEventListener("audio-level-changed",n=>{const a=n.detail;t.audioLevel=a})}function Pe(){const o=[...Y].sort(()=>Math.random()-.5).slice(0,3),t=new Map;for(let e=0;e<Y.length;e++){const s=`prompt-${e}`,i=Y[e],{text:r,color:n}=i;t.set(s,{promptId:s,text:r,weight:o.includes(i)?1:0,cc:e,color:n})}return t}const Y=[{color:"#9900ff",text:"Bossa Nova"},{color:"#5200ff",text:"Chillwave"},{color:"#ff25f6",text:"Drum and Bass"},{color:"#2af6de",text:"Post Punk"},{color:"#ffdd28",text:"Shoegaze"},{color:"#2af6de",text:"Funk"},{color:"#9900ff",text:"Chiptune"},{color:"#3dffab",text:"Lush Strings"},{color:"#d8ff3e",text:"Sparkling Arpeggios"},{color:"#d9b2ff",text:"Staccato Rhythms"},{color:"#3dffab",text:"Punchy Kick"},{color:"#ffdd28",text:"Dubstep"},{color:"#ff25f6",text:"K Pop"},{color:"#d8ff3e",text:"Neo Soul"},{color:"#5200ff",text:"Trip Hop"},{color:"#d9b2ff",text:"Thrash"}];Ee();
