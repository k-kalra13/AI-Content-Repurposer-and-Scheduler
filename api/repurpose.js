const FREE_MODELS = [
  'openrouter/free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-26b-a4b-it:free'
];

async function callOpenRouterModel(model, prompt, signal) {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const err = new Error(details?.error?.message || `OpenRouter HTTP ${response.status}`);
    err.status = response.status;
    err.details = details;
    throw err;
  }

  const data = await response.json();
  let content = (data?.choices?.[0]?.message?.content || '').trim();

  if (content.startsWith('```json')) {
    content = content.replace(/^```json\n?/, '').replace(/\n?```$/, '');
  } else if (content.startsWith('```')) {
    content = content.replace(/^```\n?/, '').replace(/\n?```$/, '');
  }

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  const parsedJson = JSON.parse(jsonMatch ? jsonMatch[0] : content);
  if (!parsedJson || typeof parsedJson.baseEnglish !== 'string' || !Array.isArray(parsedJson.platformPosts)) {
    throw new SyntaxError('LLM JSON missing baseEnglish or platformPosts');
  }
  return parsedJson;
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const { rawThoughts, platforms, wordCount } = body || {};

  if (!process.env.OPENROUTER_API_KEY) {
    return Response.json(
      { error: 'Server configuration error: OPENROUTER_API_KEY is missing in Vercel Environment Variables' },
      { status: 500 }
    );
  }

  if (!rawThoughts || !Array.isArray(platforms) || platforms.length === 0) {
    return Response.json(
      { error: 'Missing required fields: rawThoughts and platforms' },
      { status: 400 }
    );
  }

  try {
    const prompt = `
You are an expert AI content repurposer.
The user has provided some raw thoughts.
Here are your instructions:
1. Correct grammar and spelling.
2. Preserve the user's original meaning.
3. Improve sentence structure.
4. Generate platform-specific content.
5. Generate only the platforms selected by the user: ${platforms.join(', ')}.
6. CRITICAL: You MUST strictly enforce the word-count setting: "${wordCount || 'medium'}" for EVERY single platform post, including Twitter/X. If the setting is Long, then ALL posts must be Long. Do not let platform stereotypes override this length.
7. CRITICAL ANTI-HALLUCINATION: NEVER invent information, explanations, examples, opinions, or facts that are not present in the user's input.
8. The generated content must be based ONLY on the user's provided thoughts. If the input is very short (e.g., just one or two words like "Cricket"), keep the output short and close to the original input rather than inventing content or expanding on it.
9. Return ONLY valid JSON in the exact format below, with no markdown formatting, no backticks, and no extra text.

Required JSON format:
{
  "baseEnglish": "The corrected and improved version of the raw thoughts.",
  "platformPosts": [
    {
      "platform": "PlatformName",
      "content": "The generated content for this platform."
    }
  ]
}

Raw Thoughts:
${rawThoughts}
`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 22000);

    try {
      const parsedJson = await Promise.any(
        FREE_MODELS.map((model) => callOpenRouterModel(model, prompt, controller.signal))
      );
      controller.abort();
      return Response.json(parsedJson, { status: 200 });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error) {
    const errors = error instanceof AggregateError ? error.errors : [error];
    console.error('Error generating content:', errors.map((e) => e.message).join(' | '));

    if (errors.some((e) => e.name === 'TimeoutError' || e.name === 'AbortError')) {
      return Response.json(
        { error: 'AI generation timed out. Please try again.' },
        { status: 504 }
      );
    }
    const apiErr = errors.find((e) => e.status);
    if (apiErr) {
      return Response.json(
        { error: 'OpenRouter API Error', details: apiErr.details || apiErr.message },
        { status: apiErr.status }
      );
    }
    if (errors.some((e) => e instanceof SyntaxError)) {
      return Response.json(
        { error: 'Failed to parse JSON response from LLM', details: errors[0]?.message },
        { status: 500 }
      );
    }
    return Response.json(
      { error: 'Network or server error', details: error.message },
      { status: 500 }
    );
  }
}
