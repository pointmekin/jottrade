---
name: write-copy
description: Write or edit the words that a trader reads in JotTrade. Use before you write or change text on a public page (landing, AI tools, sign-in) or in the app (titles, buttons, empty states, errors, notices, emails), or when someone says that the copy is stiff, generic or reads like AI. Not for commits, pull requests, code comments or developer docs.
---

# Write copy

Good copy sounds like a trader who uses JotTrade telling another trader about it. Write natural English, with contractions. If your own instructions ask for Simplified Technical English, that covers text about the code. Used on a page, it reads like a manual.

"Words" in [DESIGN.md](../../../DESIGN.md) holds the product's terms and formats. Read it first. This skill is how to get to a good sentence.

## Steps

1. **Name the reader's question.** For each block of text, write down who reads it and what they want to know or do at that point: "I use Claude. How do I connect it?" A block with no question gets deleted.
2. **Read real pages.** For a new page or section, open two or three pages that do the same job on sites known for clear writing, such as Linear, Stripe, Supabase, Vercel or Sentry. Write down what they say first, how long it is, and what they leave out. Copy the approach, not the words. Skip this step for a button or an error.
3. **Draft by saying it.** Answer the question the way you would out loud, in one sentence. Start from that sentence, not from a feature list.
4. **Check each claim against the code.** Find the line that makes it true: the limit, the menu path, the button label. Text in the app uses the exact label on the screen.
5. **Cut.** Remove a sentence and read the rest. If the reader loses nothing, leave it out. Then do the same with words.
6. **Read the whole page in order**, as rendered text without the code. Run it past every row of "Signs of AI writing" below.

Done when every block answers a question from step 1, every claim has a line of code behind it, and no row below matches.

## What goes where

- **Page title:** what the reader gets to do. "Chat with your trading journal."
- **The line under a landing title:** the product, the action and the real names. "Connect JotTrade to Claude, ChatGPT or Codex and ask questions about your own trades."
- **Steps:** one action each, starting with the verb. Put the command or the button right there. When tools differ, let the reader pick theirs and show only those steps.
- **Examples:** things a trader would really type. "Do I trade worse after a loss?"
- **Access and privacy:** what is shared, with whom, and how to stop it. State the scope and let the reader judge it.
- **Limits:** put the limit where it changes what the reader does, once, and say what to do about it. "The AI can still get something wrong, so open the trade in JotTrade when it matters."
- **Empty state:** what shows up here and the one thing that fills it. "Name the setups you trade, then set one on each trade to see which ones pay."
- **Status:** speak up when something needs the reader. When everything works, show nothing.

How we built it, what we tested and what we have not tested belong in the pull request. If something does not work well enough to recommend, leave it off the page.

## Signs of AI writing

| Sign | Instead |
| --- | --- |
| Every sentence has the same length and shape | Join the ones that belong together. Let a short one stand alone. |
| A list of three for rhythm: "your trades, your rules and your mistakes" | Name the one that matters: "your own trades" |
| "Not just X, but Y", or a colon that sets up a reveal | Say Y |
| "Seamless", "powerful", "unlock", "effortless", "insights" | The fact that made you want the adjective |
| Reassurance: "You are always in control" | The control: "Choose which accounts it can read." |
| A closing line that sums up the paragraph | Stop one sentence earlier |
| A heading that names a topic, with a first sentence that repeats it | A heading that says the thing, then the next new fact |
| Our internals: "Which 9 tools does the MCP server have?" | The reader's words: "What can my AI tool look up?" |
| A definition before the point: "An AI tool is…" | The point. The reader knows what they use. |

## Before and after

All of these shipped or nearly shipped on the AI tools page.

**Opening**
- Before: An AI tool that you already use can read your journal and answer a question about it. JotTrade calculates each number. The tool only reads: it cannot change a trade or place an order.
- After: Connect JotTrade to Claude, ChatGPT or Codex and ask questions about your own trades.
- Why: three facts about the system became one thing the reader can do. The rest moved to where it is asked.

**Instruction**
- Before: In Settings, Your data, AI tools, select "End" next to the tool. Its next question to JotTrade fails. What the tool got before stays with the tool.
- After: In JotTrade, open Settings, Your data, AI tools and click End. The tool loses access right away, but keeps what it has already read.
- Why: it says what happens to the reader's access, not what the server does to the next request.

**Status**
- Before: This server has a connection for AI tools. You decide if a tool can read your journal.
- After: nothing. When it is off: "AI connections are turned off on this server, so these steps will not work here yet. If you run it, you can turn them on."
- Why: a working feature needs no announcement.

**Our process**
- Before: We tested the whole connection only with OpenCode. Claude.ai, Claude Desktop and ChatGPT are not tested yet.
- After: the setup steps for each tool.
- Why: the reader came to connect a tool, not to read our test report.
