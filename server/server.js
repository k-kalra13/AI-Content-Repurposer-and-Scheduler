require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 5000;
const DATA_FILE = path.join(__dirname, 'scheduled_posts.json');

// Helper functions for scheduled posts persistence
function loadScheduledPosts() {
    try {
        if (!fs.existsSync(DATA_FILE)) {
            const initialPosts = [
                {
                    id: 'post-init-1',
                    platform: 'LinkedIn',
                    content: "Consistency beats intensity every single time.\n\nSmall daily improvements compound into exponential career growth. Focus on building sustainable professional habits.\n\n#CareerGrowth #Leadership #Productivity",
                    scheduledDate: new Date(Date.now() + 3600 * 1000 * 3).toISOString().split('T')[0],
                    scheduledTime: '10:00',
                    scheduledDateTime: new Date(Date.now() + 3600 * 1000 * 3).toISOString(),
                    status: 'scheduled',
                    isPeakTime: true,
                    createdAt: new Date().toISOString()
                },
                {
                    id: 'post-init-2',
                    platform: 'Twitter',
                    content: "Coding is like going to the gym. You don't see results on Day 1, but 6 months later you look back and realize you built an entire stack.\n\nStay consistent. 🚀 #buildinpublic #dev",
                    scheduledDate: new Date(Date.now() + 3600 * 1000 * 24).toISOString().split('T')[0],
                    scheduledTime: '14:30',
                    scheduledDateTime: new Date(Date.now() + 3600 * 1000 * 24).toISOString(),
                    status: 'scheduled',
                    isPeakTime: true,
                    createdAt: new Date().toISOString()
                }
            ];
            fs.writeFileSync(DATA_FILE, JSON.stringify(initialPosts, null, 2), 'utf-8');
            return initialPosts;
        }
        const data = fs.readFileSync(DATA_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (err) {
        console.error('Error reading scheduled posts file:', err);
        return [];
    }
}

function saveScheduledPosts(posts) {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(posts, null, 2), 'utf-8');
    } catch (err) {
        console.error('Error writing scheduled posts file:', err);
    }
}

// Check and auto-publish past-due scheduled posts every minute
setInterval(() => {
    const posts = loadScheduledPosts();
    const now = new Date();
    let updated = false;

    const modified = posts.map(post => {
        if (post.status === 'scheduled' && post.scheduledDateTime && new Date(post.scheduledDateTime) <= now) {
            updated = true;
            return {
                ...post,
                status: 'published',
                publishedAt: now.toISOString()
            };
        }
        return post;
    });

    if (updated) {
        saveScheduledPosts(modified);
        console.log(`[Scheduler] Auto-published due posts at ${now.toLocaleTimeString()}`);
    }
}, 60000);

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

// ================= SCHEDULER API ENDPOINTS ================= //

// Get all scheduled posts
app.get('/api/schedule', (req, res) => {
    try {
        const posts = loadScheduledPosts();
        // Sort: upcoming scheduled first (by scheduledDateTime asc), then published (by publishedAt desc)
        posts.sort((a, b) => {
            if (a.status === 'scheduled' && b.status === 'scheduled') {
                return new Date(a.scheduledDateTime || a.scheduledDate) - new Date(b.scheduledDateTime || b.scheduledDate);
            }
            if (a.status === 'scheduled') return -1;
            if (b.status === 'scheduled') return 1;
            return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt);
        });
        res.json(posts);
    } catch (error) {
        res.status(500).json({ error: 'Failed to retrieve scheduled posts', details: error.message });
    }
});

// Schedule a new post
app.post('/api/schedule', (req, res) => {
    try {
        const { platform, content, scheduledDate, scheduledTime, isPeakTime } = req.body;

        if (!platform || !content || !scheduledDate || !scheduledTime) {
            return res.status(400).json({ error: 'platform, content, scheduledDate, and scheduledTime are required' });
        }

        const scheduledDateTime = new Date(`${scheduledDate}T${scheduledTime}:00`).toISOString();
        const newPost = {
            id: `post-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            platform,
            content: content.trim(),
            scheduledDate,
            scheduledTime,
            scheduledDateTime,
            status: 'scheduled',
            isPeakTime: Boolean(isPeakTime),
            createdAt: new Date().toISOString()
        };

        const posts = loadScheduledPosts();
        posts.push(newPost);
        saveScheduledPosts(posts);

        res.status(201).json(newPost);
    } catch (error) {
        res.status(500).json({ error: 'Failed to schedule post', details: error.message });
    }
});

// Batch schedule multiple posts (e.g. from repurposed output)
app.post('/api/schedule/batch', (req, res) => {
    try {
        const { posts: newPosts } = req.body;

        if (!Array.isArray(newPosts) || newPosts.length === 0) {
            return res.status(400).json({ error: 'An array of posts is required' });
        }

        const currentPosts = loadScheduledPosts();
        const createdPosts = [];

        for (const item of newPosts) {
            if (!item.platform || !item.content || !item.scheduledDate || !item.scheduledTime) {
                continue;
            }
            const scheduledDateTime = new Date(`${item.scheduledDate}T${item.scheduledTime}:00`).toISOString();
            const postObj = {
                id: `post-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                platform: item.platform,
                content: item.content.trim(),
                scheduledDate: item.scheduledDate,
                scheduledTime: item.scheduledTime,
                scheduledDateTime,
                status: 'scheduled',
                isPeakTime: Boolean(item.isPeakTime),
                createdAt: new Date().toISOString()
            };
            currentPosts.push(postObj);
            createdPosts.push(postObj);
        }

        saveScheduledPosts(currentPosts);
        res.status(201).json({ message: `Successfully scheduled ${createdPosts.length} posts`, posts: createdPosts });
    } catch (error) {
        res.status(500).json({ error: 'Failed to batch schedule posts', details: error.message });
    }
});

// Update a scheduled post
app.put('/api/schedule/:id', (req, res) => {
    try {
        const { id } = req.params;
        const { platform, content, scheduledDate, scheduledTime, status, isPeakTime } = req.body;

        const posts = loadScheduledPosts();
        const index = posts.findIndex(p => p.id === id);

        if (index === -1) {
            return res.status(400).json({ error: 'Post not found' });
        }

        const existing = posts[index];
        const updatedDate = scheduledDate || existing.scheduledDate;
        const updatedTime = scheduledTime || existing.scheduledTime;
        const scheduledDateTime = (updatedDate && updatedTime) 
            ? new Date(`${updatedDate}T${updatedTime}:00`).toISOString() 
            : existing.scheduledDateTime;

        posts[index] = {
            ...existing,
            platform: platform || existing.platform,
            content: content !== undefined ? content.trim() : existing.content,
            scheduledDate: updatedDate,
            scheduledTime: updatedTime,
            scheduledDateTime,
            status: status || existing.status,
            isPeakTime: isPeakTime !== undefined ? Boolean(isPeakTime) : existing.isPeakTime,
            updatedAt: new Date().toISOString()
        };

        saveScheduledPosts(posts);
        res.json(posts[index]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to update scheduled post', details: error.message });
    }
});

// Publish a post immediately
app.post('/api/schedule/:id/publish', (req, res) => {
    try {
        const { id } = req.params;
        const posts = loadScheduledPosts();
        const index = posts.findIndex(p => p.id === id);

        if (index === -1) {
            return res.status(404).json({ error: 'Post not found' });
        }

        posts[index].status = 'published';
        posts[index].publishedAt = new Date().toISOString();

        saveScheduledPosts(posts);
        res.json({ message: 'Post published successfully', post: posts[index] });
    } catch (error) {
        res.status(500).json({ error: 'Failed to publish post', details: error.message });
    }
});

// Delete a scheduled post
app.delete('/api/schedule/:id', (req, res) => {
    try {
        const { id } = req.params;
        let posts = loadScheduledPosts();
        const initialLength = posts.length;
        posts = posts.filter(p => p.id !== id);

        if (posts.length === initialLength) {
            return res.status(404).json({ error: 'Post not found' });
        }

        saveScheduledPosts(posts);
        res.json({ message: 'Post removed from schedule' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete post', details: error.message });
    }
});

const server = app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});

server.on('error', (err) => {
    console.error('Server error:', err);
});
