require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 5000;

app.post('/api/repurpose', async (req, res) => {
    const { rawThoughts, platforms, wordCount } = req.body;

    if (!process.env.OPENROUTER_API_KEY) {
        return res.status(500).json({ error: 'Server configuration error: OPENROUTER_API_KEY is missing' });
    }

    if (!rawThoughts || !platforms || platforms.length === 0) {
        return res.status(400).json({ error: 'Missing required fields: rawThoughts and platforms' });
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

        const response = await axios.post(
            'https://openrouter.ai/api/v1/chat/completions',
            {
                route: 'fallback',
                models: [
                    'google/gemma-4-26b-a4b-it:free',
                    'google/gemma-4-31b-it:free',
                    'liquid/lfm-2.5-2.6b:free'
                ],
                messages: [
                    { role: 'user', content: prompt }
                ]
            },
            {
                headers: {
                    'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        let content = response.data.choices[0].message.content.trim();

        // Remove markdown backticks if the model includes them
        if (content.startsWith('\`\`\`json')) {
            content = content.replace(/^\`\`\`json\n?/, '').replace(/\n?\`\`\`$/, '');
        } else if (content.startsWith('\`\`\`')) {
            content = content.replace(/^\`\`\`\n?/, '').replace(/\n?\`\`\`$/, '');
        }

        const parsedJson = JSON.parse(content);
        return res.json(parsedJson);

    } catch (error) {
        console.error('Error generating content:', error.message);

        if (error.response) {
            return res.status(error.response.status).json({ error: 'OpenRouter API Error', details: error.response.data });
        } else if (error instanceof SyntaxError) {
            return res.status(500).json({ error: 'Failed to parse JSON response from LLM', details: error.message });
        } else {
            return res.status(500).json({ error: 'Network or server error', details: error.message });
        }
    }
});

const server = app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});

server.on('error', (err) => {
    console.error('Server error:', err);
});
