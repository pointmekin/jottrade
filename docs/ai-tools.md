# AI tools

An AI tool can read your journal and answer a question about it. JotTrade calculates each figure, so the tool gives the same numbers as the pages.

Each server has a short form of this guide for a trader, at `/ai-tools`. Its text is in `src/components/ai/`, and the steps for each AI tool are in `providers.ts`. Change both when a tool or a step changes.

## Connect a tool

This is off by default. The owner of the server turns it on with `AI_CONNECTIONS=on`. See [Self-hosting](self-hosting.md#ai-tools) for your own server.

1. In JotTrade, open Settings, Your data, AI tools. Copy the address. It ends with `/mcp`.
2. Add the address to your AI tool as an MCP server or a connector.
3. The tool opens JotTrade in the browser. Sign in, choose the accounts, and select **Allow reading**.
4. Ask a question, for example "How did my gold trades do last month?".

| Tool | How to add the address |
| --- | --- |
| Claude Code | `claude mcp add --scope user --transport http jottrade <address>`, then `claude mcp login jottrade` |
| Codex | `codex mcp add jottrade --url <address>`, then `codex mcp login jottrade` |
| OpenCode | Add it to `mcp` in `opencode.json` with `"type": "remote"`, then `opencode mcp auth jottrade` |
| Claude.ai | Connectors, Add, Add custom connector. The server must be open to the internet. |
| ChatGPT | Plugins, the plus button, Add custom MCP server. Your plan must permit this, and the server must be open to the internet. |

If Claude Code says "not allowed by enterprise policy", look for `allowedMcpServers` in `~/.claude/settings.json`. Claude Code shows this message also for a list of your own. Add `{ "serverName": "jottrade" }` to the list.

## What we tested

| Tool | Result |
| --- | --- |
| OpenCode 2.6.7 | Connect, a question for each tool, the notes off and on, and end the connection work. |
| Codex 0.180.0 | Connect and end work. A question to its model is not tested. |
| Claude Code 2.1.358 | Connect, a question for each tool, the notes off and on, and end the connection work. The ten questions of `scripts/skills/questions.ts` also got good answers, with the model `sonnet`. |
| Claude.ai, Claude Desktop, ChatGPT | Not tested. Their documentation describes the registration that JotTrade uses. |

JotTrade accepts a tool that publishes a Client ID Metadata Document. It does not accept an open registration, so a tool that has only that cannot connect. It also does not accept a request that asks for a new sign-in (`prompt=login`). It serves the MCP versions 2026-07-28 and 2025-06-18.

## What a tool can read

| Tool | What it gives |
| --- | --- |
| `list_accounts` | The accounts that you chose, with the currency and the last broker sync. It leaves out archived accounts and says how many there are |
| `get_today` | The result of the trading day, and what is left before each limit |
| `get_open_risk` | Each open trade with its stop, its risk and its last price, and the risk of all of them |
| `search_trades` | The trades that match the filters of the Trades page, 50 in a page, with the count and the result of all of them |
| `get_trade` | One trade with its plan, its fills, its result and its rule check. The notes are off until you turn them on. |
| `check_trade` | The check of "Log trade" for a trade that you think about: each rule, the risk with your open trades of the symbol, and the largest size inside your loss limits. It saves nothing. |
| `get_performance` | The totals of a period, with the part that is not from a closed trade (fees, swaps, dividends and partial exits of open trades), and the same by strategy, symbol, side, weekday and session, with the times of your sessions |
| `get_habits` | The habits of a period, and which ones stand out |
| `get_rule_results` | Your rules, how often each was kept, broken or "Not known", and the newest breaks |

Examples of a question:

- "How much do I lose if each stop is hit?"
- "Show my losing gold trades of last month, and look at the largest one."
- "Which habit costs me the most?"
- "Which rule do I break most often?"
- "I want to buy 0.2 lots of EURUSD at 1.10 with a stop at 1.09. Does it fit my rules?"

- A tool reads only the accounts that you chose. To change them, end the connection and connect again.
- A tool cannot read an archived account. It can read the account again after you press "Use again" in Settings, Accounts.
- The answers have your amounts, also when "Hide amounts" is on. They have the names of your accounts, strategies, sessions and symbols, and your tags and mistakes.
- Your notes stay in JotTrade, except when you select "Also let it read the notes of my trades" for a connection. The notes are then in the answer of `get_trade` only. To turn them off, end the connection and connect again.
- Your screenshots and broker keys always stay in JotTrade.
- An answer says "Few trades" under 20 trades, and "Not known" for a fact that the journal does not have.
- A tool cannot change a trade or place an order.
- `check_trade` reads the facts of this moment, so an old broker sync can miss an open trade. A missing stop or exchange rate makes the risk "Not known". A missing balance makes only the risk in percent "Not known". For a symbol that JotTrade does not know and you did not save, the tool needs the whole contract: for a stock in shares the currency of the price, and for another contract also its unit and the money of a point. The check is not an opinion on the trade, and JotTrade cannot stop an order.
- One connection can ask 120 times in a minute.

## Skills

A skill is a text file that tells an AI tool how to do one task. JotTrade has three, in [`skills/`](../skills):

| Skill | What it does |
| --- | --- |
| `jottrade-weekly-review` | The week in numbers, the last promise, the broken rules, at most three trades to look at, and one question for the next week |
| `jottrade-trade-check` | Asks for the entry, the stop and the size, checks the trade against your rules, and reads the result back |
| `jottrade-full-audit` | A long period by strategy, symbol, session, habit and rule: what is known, what is not known, and what has too few trades |

A skill holds only the method. The numbers come from the tools above, so connect the AI tool first. No tool gives your promises, so the weekly review asks you for the last one.

`npx skills add https://github.com/pointmekin/jottrade/tree/main/skills` installs them in the AI tools that it finds. You can also copy the folder of a skill to the skills folder of your AI tool, then start the tool again:

| Tool | Folder |
| --- | --- |
| Claude Code | `~/.claude/skills/` |
| Codex | `~/.agents/skills/` |
| OpenCode | `~/.config/opencode/skills/` |

Then ask, for example: "Do my weekly review", "Check this trade before I place it", or "Do a full audit of this year".

### Check the skills

`scripts/skills/questions.ts` has questions with known answers on the seeded data. Run them again when a tool or a skill changes:

```sh
npm run proof -- up --reset
npm run skills:check -- <OpenCode model>
npm run proof -- down --all
```

The command asks OpenCode, in an empty folder with only the three skills. It checks that each number of an answer comes from JotTrade, and that the answer says what it must say. It writes each answer to a file. Read them, because a check of words is not enough. OpenCode must be installed. If `npm run` finds another copy of it, set `OPENCODE_BIN` to the path of the right one. `opencode models` lists the models. The command gives OpenCode an empty home folder, so it uses no sign-in and no other skill of yours, and it deletes that folder at the end. A free model of OpenCode needs no sign-in, but it has a limit. The command uses the database of the proof.

## What the server stores

- An access token is not stored, or is stored only as a hash. A refresh token is stored as a hash.
- For 30 seconds after a renewal, the server keeps its answer, encrypted with `BETTER_AUTH_SECRET`. So a tool that lost the answer can ask again.

## End a connection

Settings, Your data, AI tools, **End**. The next request of the tool fails. A new password from "Forgot password?" also ends each connection. A tool that you do not use for 30 days must connect again.
