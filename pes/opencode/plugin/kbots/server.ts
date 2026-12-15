// Forwards the agent's Telegram replies to the PES bot (tmodules/factcheck.py). kbots owns the bot token,
// validates every call and decides the effect; a rejection comes back as text the model can act on.
import type { Plugin } from "@opencode/plugin/promise/plugin"
import { Telemetry, telemetry } from "./telemetry"

const { KBOTS_CALLBACK_URL: callbackUrl, KBOTS_CALLBACK_TOKEN: callbackToken } = process.env // required by flake.nix pes-opencode

// A thrown error (kbots down, timeout) reaches the model as a tool error and the turn continues. After a timeout
// kbots may still have posted; the one-answer-per-trigger rule makes a retry harmless.
const forward = async (sessionID: string, input: unknown, signal: AbortSignal) => {
  const response = await fetch(new URL("/opencode/reply", callbackUrl), {
    method: "POST",
    headers: { Authorization: `Bearer ${callbackToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionID, input }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    redirect: "error" // a misconfigured URL must not carry the token elsewhere
  })
  const body = (await response.text()).slice(0, 2048)
  return response.ok ? body : `kbots rejected the call (HTTP ${response.status}): ${body}`
}

// Types only: opencode validates input against these schemas before execute. kbots enforces the limits the
// descriptions state. Never add a `pattern` keyword - it makes opencode skip validation of the whole schema.
export default {
  id: "kbots.telegram",
  setup: async (ctx) => {
    const stats = telemetry(ctx)
    await ctx.rpc.register(Telemetry, { snapshot: stats.snapshot })
    // Without forcing, the model can stop after its research without replying. Forcing lasts until the turn's trigger,
    // the newest in the context (a turn takes one queued prompt), has a kbots_reply call, a rejected one too. Calls run
    // inside `execute`, out of the context's tool calls, so kbots_reply records them. After a restart the record is
    // empty and a resumed turn is forced again; kbots rejects a second answer to a trigger, and that call ends it.
    const replied = new Set<string>() // `${sessionID} ${trigger_message_id}`
    await ctx.session.hook("context", (event) => {
      if (event.agent === "vehicles") {
        // The table's result is the call itself: forced one per step until one passes opencode's schema check, then
        // withdrawn, so a session records exactly one (pes/src/tmodules/table.py parse_messages).
        const recorded = event.messages.some((message) =>
          message.content.some((part) => part.type === "tool-result" && part.name === "kbots_vehicles" && part.result.type !== "error")
        )
        if (recorded) event.tools = {}
        else Object.assign(event.options, { allowedTools: { toolNames: Object.keys(event.tools), mode: "required" }, parallelToolCalls: false })
        return
      }
      let trigger: string | undefined
      for (const message of event.messages) {
        for (const part of message.content) {
          if (message.role === "user" && part.type === "text" && part.text.startsWith("<trigger>\n"))
            trigger = /^message_id: (\d+)$/m.exec(part.text.slice(0, part.text.indexOf("</trigger>")))?.[1] // kbots' block, not chat text
        }
      }
      if (trigger === undefined || replied.has(`${event.sessionID} ${trigger}`)) return
      event.options.allowedTools = { toolNames: Object.keys(event.tools), mode: "required" } // OpenAI tool_choice "required"
    })
    // OpenAI's hosted web_search, which comes with the ChatGPT plan, searches and opens pages for the model. opencode
    // parses its calls but cannot request the tool, so it joins each agent step's websocket request. A session that
    // fell back to HTTP goes without it until the sidecar restarts, with only opencode's keyless websearch left.
    await ctx.session.hook(
      "experimental.ws.send",
      (event) => {
        if (event.kind !== "primary" || event.agent !== "factcheck") return // skips compaction, the only other request on the socket
        const frame = JSON.parse(event.frame)
        frame.tools = [...(frame.tools ?? []), { type: "web_search" }]
        if (frame.tool_choice?.type === "allowed_tools") frame.tool_choice.tools.push({ type: "web_search" }) // else the forcing locks it out
        event.frame = JSON.stringify(frame)
      },
      { providerID: "openai" } // the only provider that knows this tool
    )
    await ctx.tool.transform((editor) => {
      for (const name of ["websearch", "webfetch"]) editor.update(name, (tool) => void (tool.options = { ...tool.options, codemode: true })) // opencode registers both direct
      editor.add({
        name: "kbots_reply",
        options: { codemode: true },
        description:
          "Reply in Telegram to one trigger message. kbots posts an optional \"Verdict:\" line, then one \"- point\" line " +
          "per point followed by its `sources` as numbered superscript links. Returns `sent`, or why kbots rejected the call.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["trigger_message_id", "reply_to", "points"],
          properties: {
            trigger_message_id: { type: "integer", description: "message_id from the <trigger> block you answer." },
            reply_to: {
              type: "integer",
              description: "message_id to post the answer under: the tag or a message this trigger showed you, never the bot's own."
            },
            verdict: {
              type: "string",
              description:
                "True, false, misleading, partly true, baseless (nothing backs it after scrutiny) or unverified (too new or obscure to check), " +
                "in the reply language (\"Неправда\"). " +
                "Omit when there is no claim to judge, such as an opinion or an open question."
            },
            points: {
              type: "array",
              description: "1 to 3 points; add one only for a new fact.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "sources"],
                properties: {
                  text: {
                    type: "string",
                    description:
                      "One point, at most 500 characters, usually far fewer, in Telegram HTML: <b>, <i>, <u>, <s>, <code>, <pre> for monospace such as " +
                      "ASCII art, <blockquote>; write < and & in text as &lt; and &amp;. Never markdown or ```: Telegram shows " +
                      "them literally. Plain keyboard punctuation: - for dashes, ' and \" for apostrophes and quotes, never \u2014, \u2013, \u2019, \u201c\u201d " +
                      "or \u00ab\u00bb. No verdict, bullet, URL or citation mark ([1], ¹) - kbots adds those."
                  },
                  sources: {
                    type: "array",
                    items: { type: "string" },
                    description: "Up to 4 URLs you opened that say what this point claims. Empty only for a point with no factual claim."
                  }
                }
              }
            }
          }
        },
        execute: async (input, { sessionID, signal }) => {
          replied.add(`${sessionID} ${(input as { trigger_message_id: number }).trigger_message_id}`)
          return { content: await forward(sessionID, input, signal) }
        }
      })
      // The table's agent: kbots reads the call's input from the session, the same shape as tmodules/table.py's Item.
      editor.add({
        name: "kbots_vehicles",
        description: "Record every vehicle in the posts. Call it once, with an empty list when there is none.",
        input: {
          type: "object",
          additionalProperties: false,
          required: ["vehicles"],
          properties: {
            vehicles: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["name", "status"],
                properties: {
                  name: {
                    type: "string",
                    description: "Full english vehicle name, including type (T72M1 MBT, M113 APC etc)."
                  },
                  ownership: {
                    type: "string",
                    enum: ["ru", "ua"],
                    description: "Who the equipment belonged to originally. Omit only when the post names neither."
                  },
                  status: {
                    type: "string",
                    enum: ["damaged", "destroyed", "captured"],
                    description: "damaged also covers equipment left behind."
                  },
                  post_date: {
                    type: "string",
                    description:
                      "The date the post gives, as day.month.year (20.4.2024). A season with a year is its first day (winter 01.01, " +
                      "spring 01.03, summer 01.06, fall 01.09), a month its first day, a year alone 01.12 of it. Omit when the post gives none."
                  }
                }
              }
            }
          }
        },
        execute: async (input) => ({ content: `Recorded ${(input as { vehicles: unknown[] }).vehicles.length} vehicles.` })
      })
    })
    return stats.stop
  }
} satisfies Plugin
