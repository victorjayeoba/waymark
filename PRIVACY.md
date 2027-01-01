# Waymark privacy policy

Last updated: 1 January 2027

Waymark is an open-source Chrome extension made by Victor Jayeoba. It does tasks on websites for you, driven by an AI you choose. This policy explains what it handles and where that goes.

## The short version

Waymark has no account, no server and no analytics. Nothing is sent to Victor Jayeoba or to Waymark. Page content goes only to the AI you set up, and everything else stays in your browser.

## What Waymark handles

**Page content.** While a task runs, Waymark reads the tab it is working in: its text, buttons, fields and, when a page has no readable text, a screenshot. It sends this to the AI you chose so the AI can pick the next step. That is either:

- the AI provider whose key you entered in Waymark's settings (Groq, OpenAI, OpenRouter or an endpoint you name), under that provider's own privacy policy, or
- an AI agent on your own computer that connects through the local waymark-mcp helper, which runs only on 127.0.0.1.

Waymark reads only the tab a task is running in, and only while the task runs.

**Your AI provider key and settings.** Stored on your device in Chrome's extension storage. The key is sent only to the provider it belongs to.

**Saved routes.** The steps of finished tasks, stored on your device so Waymark can replay them. Values that change between runs, like a search term, are saved as blanks rather than kept.

**Run history.** For each task: the site, when it ran, how long it took, whether it worked, and how much AI it used. Stored on your device and never sent anywhere.

**Saved logins.** If you save a login in Waymark, it is stored on your device and typed only into the sign-in page of its own site. It is never sent to the AI or anywhere else.

**Details you give for a task.** If you give a name, email or other detail for a form, Waymark types it into the site you asked it to use. Those details are also sent to your AI as part of the task.

## What Waymark does not do

- It does not sell or share your data with anyone.
- It does not use your data for advertising, credit or anything unrelated to doing your tasks.
- It does not pay for anything. Steps that could spend money wait for your approval, and payment is always left to you.

## Deleting your data

Remove the extension from Chrome and everything it stored is deleted. You can also delete a single saved login in Waymark's settings.

## Contact

Questions: open an issue at https://github.com/victorjayeoba/waymark/issues
