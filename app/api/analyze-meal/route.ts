import { NextResponse } from "next/server"

import { decryptSecret } from "@/lib/crypto"
import { createClient } from "@/lib/supabase/server"

// gpt-4o-mini: cheap vision model, plenty for food estimates.
const OPENAI_MODEL = "gpt-4o-mini"

const RESPONSE_SCHEMA = {
  type: "json_schema",
  json_schema: {
    name: "meal_estimate",
    strict: true,
    schema: {
      type: "object",
      properties: {
        food_name: {
          type: "string",
          description: "Short name for the meal, e.g. 'Chicken alfredo'",
        },
        calories: { type: "integer" },
        protein: { type: "number", description: "grams" },
        carbs: { type: "number", description: "grams" },
        fat: { type: "number", description: "grams" },
        fiber: { type: "number", description: "grams of dietary fiber" },
        sugar: { type: "number", description: "grams of total sugar" },
        portion_size: {
          type: "string",
          description: "Estimated portion, e.g. '1 plate, ~350g'",
        },
        notes: {
          type: "string",
          description: "One short sentence on what the estimate assumed",
        },
      },
      required: [
        "food_name",
        "calories",
        "protein",
        "carbs",
        "fat",
        "fiber",
        "sugar",
        "portion_size",
        "notes",
      ],
      additionalProperties: false,
    },
  },
} as const

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  }

  // Each user brings their own OpenAI key (saved in Settings, stored
  // encrypted). The server env key is a fallback for the app owner.
  let apiKey: string | null = null
  const { data: settings } = await supabase
    .from("user_settings")
    .select("openai_api_key")
    .maybeSingle()
  if (settings?.openai_api_key) {
    try {
      apiKey = decryptSecret(settings.openai_api_key)
    } catch {
      apiKey = null
    }
  }
  apiKey ??= process.env.OPENAI_API_KEY || null

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "No OpenAI API key found. Add yours in Extras → OpenAI key.",
      },
      { status: 400 }
    )
  }

  const form = await request.formData()
  const image = form.get("image")
  const name = String(form.get("name") ?? "").trim()
  const details = String(form.get("details") ?? "").trim()
  const estimate = String(form.get("estimate") ?? "low").trim()
  // "Not right?" in the app: what the first estimate said, and the fix.
  const correction = String(form.get("correction") ?? "").trim().slice(0, 500)
  const previous = String(form.get("previous") ?? "").trim().slice(0, 200)

  if (!(image instanceof File) || image.size === 0) {
    return NextResponse.json({ error: "No photo provided." }, { status: 400 })
  }

  const bytes = Buffer.from(await image.arrayBuffer())
  const dataUrl = `data:${image.type || "image/jpeg"};base64,${bytes.toString("base64")}`

  // How to resolve the plausible range of values. Comes from the user's
  // saved nutrition goals; defaults to "low" so an unknown value stays on
  // the conservative side.
  const ESTIMATE_GUIDANCE: Record<string, string> = {
    low:
      "Whenever a range of values is plausible, choose the LOW end of the range" +
      " for calories, protein, carbs, fat, fiber, and sugar — never the midpoint or high end.",
    middle:
      "Whenever a range of values is plausible, choose the MIDDLE of the range" +
      " for calories, protein, carbs, fat, fiber, and sugar — a balanced best guess.",
    high:
      "Whenever a range of values is plausible, choose the HIGH end of the range" +
      " for calories, protein, carbs, fat, fiber, and sugar — never the midpoint or low end.",
  }

  const prompt = [
    "Estimate the nutrition of the food in this photo (total for everything visible).",
    name && `The user calls it: "${name}".`,
    details && `The user says it contains: ${details}.`,
    ESTIMATE_GUIDANCE[estimate] ?? ESTIMATE_GUIDANCE.low,
    correction &&
      `A first estimate of this photo was wrong${previous ? ` (it said: ${previous})` : ""}. ` +
        `The user corrected it: "${correction}". Re-estimate with that correction; it overrides what the photo seems to show.`,
  ]
    .filter(Boolean)
    .join(" ")

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      max_tokens: 400,
      response_format: RESPONSE_SCHEMA,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  })

  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const message =
      body?.error?.message ?? `OpenAI request failed (${res.status}).`
    return NextResponse.json({ error: message }, { status: 502 })
  }

  const completion = await res.json()
  const content = completion.choices?.[0]?.message?.content

  try {
    return NextResponse.json(JSON.parse(content))
  } catch {
    return NextResponse.json(
      { error: "The model returned an unreadable response. Try again." },
      { status: 502 }
    )
  }
}
