# Self-Hosted Lyria RealTime Alternative: deploy to Cloud Run

<walkthrough-tutorial-duration duration="30"></walkthrough-tutorial-duration>

This deploys your own replacement for the Lyria RealTime API: a **Magenta RealTime 2**
server on a Cloud Run **NVIDIA L4 GPU**, plus the PromptDJ demo apps. It costs about
$1 an hour while someone is playing, and nothing when nobody is.

## Pick a project

<walkthrough-project-setup billing="true"></walkthrough-project-setup>

Make it the default for this terminal:

```sh
gcloud config set project <walkthrough-project-id/>
```

## Deploy

Run this in the terminal (you're already in the repo):

```sh
./deploy/cloudrun/deploy.sh
```

It builds the server with Cloud Build (20–30 minutes the first time, about 5 after
that), deploys it to Cloud Run with one L4 GPU, and waits until the model is ready.
At the end it prints **your server's URL**.

Your server is public: anyone who has the URL can use it. If your organization
doesn't allow public services, or you want people to sign in with Google, deploy
this way instead:

```sh
ACCESS_MODE=iap ./deploy/cloudrun/deploy.sh
```

## Try it

Open your server's URL, pick an app (PromptDJ, PromptDJ MIDI, Prompt DJ Kaoss or
Lyria Snake) and press play. The bar in each app's bottom-left corner switches apps
and models (MRT2 Small or Base).

When nobody has played for a while, the GPU shuts down to save money; the next
visit takes 1–2 minutes to start it again (the page shows progress).

## Use it from your app

Follow
[Step 2 of the README](https://github.com/magenta/self-hosted-lyria-rt-alternative#step-2-point-your-app-at-it):
change your app's import, and replace `https://YOUR-SERVER` in the examples with
your server's URL. To look up the URL again:

```sh
gcloud run services describe mrt2-prompt-dj --region=us-central1 --format='value(status.url)'
```

## Clean up

To stop all charges, delete the service and its images:

```sh
gcloud run services delete mrt2-prompt-dj --region=us-central1
gcloud artifacts repositories delete prompt-dj --location=us-central1
```

<walkthrough-conclusion-trophy></walkthrough-conclusion-trophy>
