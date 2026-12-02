require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const youtubeService = require('./youtubeService');
const shortGeneratorService = require('./shortGeneratorService');

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const STORAGE_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
}
const DATA_FILE = path.join(STORAGE_DIR, 'scheduled_posts.json');
const UPLOADS_DIR = path.join(STORAGE_DIR, 'uploads');

function getRequestBaseUrl(req) {
    return (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

app.get('/', (req, res) => {
    res.json({ status: 'ok', service: 'social-spark-scheduler-backend' });
});

app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}-${safeName}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 250 * 1024 * 1024 }, // 250MB limit
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('video/')) {
            cb(null, true);
        } else {
            cb(new Error('Only video files (mp4, mov, webm, etc.) are supported for YouTube uploads.'));
        }
    }
});

function cleanupLocalVideo(videoPath) {
    try {
        if (videoPath && videoPath.startsWith(UPLOADS_DIR) && fs.existsSync(videoPath)) {
            fs.unlinkSync(videoPath);
        }
    } catch (err) {
        console.warn('Could not clean up temporary video file:', err.message);
    }
}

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

async function publishPostRecord(post) {
    if (post.platform === 'YouTube' && !post.youtubeVideoId) {
        let videoPathToUpload = post.videoPath;

        if ((!videoPathToUpload || !fs.existsSync(videoPathToUpload)) && post.autoGenerateShort !== false) {
            const generated = await shortGeneratorService.generateShortVideo({
                title: post.videoTitle || (post.content || '').split('\n')[0],
                description: post.content,
                outputDir: UPLOADS_DIR
            });
            videoPathToUpload = generated.videoPath;
        }

        const result = await youtubeService.uploadVideoToYouTube({
            videoPath: videoPathToUpload,
            title: post.videoTitle,
            description: post.content,
            privacyStatus: post.privacyStatus || 'private'
        });

        cleanupLocalVideo(videoPathToUpload);

        return {
            ...post,
            status: 'published',
            publishedAt: new Date().toISOString(),
            youtubeVideoId: result.videoId,
            publishedUrl: result.url,
            studioUrl: result.studioUrl,
            privacyStatus: result.privacyStatus,
            publishError: null,
            videoPath: null,
            videoFilename: null
        };
    }

    return {
        ...post,
        status: 'published',
        publishedAt: new Date().toISOString(),
        publishError: null
    };
}

const publishingIds = new Set();

async function publishPostById(id) {
    if (publishingIds.has(id)) {
        const current = loadScheduledPosts().find(p => p.id === id);
        if (current) return current;
        throw new Error('Post upload is already in progress');
    }

    publishingIds.add(id);
    try {
        const posts = loadScheduledPosts();
        const index = posts.findIndex(p => p.id === id);
        if (index === -1) {
            throw new Error('Post not found');
        }
        if (posts[index].status === 'published') {
            return posts[index];
        }

        const updatedPost = await publishPostRecord(posts[index]);
        const latestPosts = loadScheduledPosts();
        const latestIdx = latestPosts.findIndex(p => p.id === id);
        if (latestIdx !== -1) {
            latestPosts[latestIdx] = updatedPost;
            saveScheduledPosts(latestPosts);
        }
        return updatedPost;
    } finally {
        publishingIds.delete(id);
    }
}

// Check and auto-publish past-due scheduled posts every 15 seconds
let isAutoPublishRunning = false;
setInterval(async () => {
    if (isAutoPublishRunning) return;
    isAutoPublishRunning = true;

    try {
        const posts = loadScheduledPosts();
        const now = new Date();

        for (const post of posts) {
            if (
                post.status === 'scheduled' &&
                !publishingIds.has(post.id) &&
                post.scheduledDateTime &&
                new Date(post.scheduledDateTime) <= now
            ) {
                try {
                    await publishPostById(post.id);
                    console.log(`[Scheduler] Auto-published ${post.id} (${post.platform}) at ${now.toLocaleTimeString()}`);
                } catch (err) {
                    const latestPosts = loadScheduledPosts();
                    const idx = latestPosts.findIndex(p => p.id === post.id);
                    if (idx !== -1 && latestPosts[idx].publishError !== err.message) {
                        latestPosts[idx] = { ...latestPosts[idx], publishError: err.message };
                        saveScheduledPosts(latestPosts);
                    }
                    console.error(`[Scheduler] Auto-publish failed for ${post.id} (${post.platform}):`, err.message);
                }
            }
        }
    } finally {
        isAutoPublishRunning = false;
    }
}, 15000);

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
                    'meta-llama/llama-3.3-70b-instruct:free',
                    'openrouter/free'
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

// ================= YOUTUBE OAUTH & UPLOAD ENDPOINTS ================= //

app.get('/api/youtube/status', (req, res) => {
    res.json(youtubeService.getConnectionStatus());
});

app.get('/auth/youtube', (req, res) => {
    try {
        const url = youtubeService.getAuthUrl();
        res.redirect(url);
    } catch (error) {
        res.status(400).send(`
            <html>
                <body style="font-family: sans-serif; padding: 32px; max-width: 600px; margin: auto;">
                    <h2 style="color: #dc2626;">YouTube OAuth Not Configured</h2>
                    <p>${error.message}</p>
                    <p>Add <code>YOUTUBE_CLIENT_ID</code>, <code>YOUTUBE_CLIENT_SECRET</code>, and <code>YOUTUBE_REDIRECT_URI=http://localhost:5000/auth/youtube/callback</code> to <code>server/.env</code> and restart the server.</p>
                </body>
            </html>
        `);
    }
});

app.get('/auth/youtube/callback', async (req, res) => {
    const { code, error } = req.query;

    if (error || !code) {
        return res.status(400).send(`
            <html>
                <body style="font-family: sans-serif; padding: 32px; text-align: center;">
                    <h2 style="color: #dc2626;">YouTube Authorization Cancelled or Failed</h2>
                    <p>${error || 'No authorization code returned.'}</p>
                    <script>setTimeout(() => window.close(), 2500);</script>
                </body>
            </html>
        `);
    }

    try {
        const record = await youtubeService.handleOAuthCallback(code);
        return res.send(`
            <html>
                <body style="font-family: sans-serif; padding: 32px; text-align: center; background: #f8fafc;">
                    <div style="background: white; border-radius: 16px; padding: 28px; max-width: 440px; margin: 40px auto; box-shadow: 0 4px 16px rgba(0,0,0,0.08);">
                        <h2 style="color: #16a34a; margin-bottom: 8px;">YouTube Connected!</h2>
                        <p style="color: #475569;">Channel: <strong>${record.channelTitle}</strong></p>
                        <p style="color: #64748b; font-size: 13px;">You can close this window and return to the scheduler.</p>
                    </div>
                    <script>
                        if (window.opener) {
                            window.opener.postMessage({ type: 'YOUTUBE_AUTH_SUCCESS', channelTitle: ${JSON.stringify(record.channelTitle)} }, '*');
                        }
                        setTimeout(() => window.close(), 1500);
                    </script>
                </body>
            </html>
        `);
    } catch (err) {
        return res.status(500).send(`
            <html>
                <body style="font-family: sans-serif; padding: 32px; text-align: center;">
                    <h2 style="color: #dc2626;">Failed to Connect YouTube</h2>
                    <p>${err.message}</p>
                </body>
            </html>
        `);
    }
});

app.post('/api/youtube/disconnect', (req, res) => {
    try {
        youtubeService.disconnectYouTube();
        res.json({ message: 'YouTube account disconnected' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to disconnect YouTube', details: error.message });
    }
});

// Preview generated or attached local videos safely
app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    const filePath = path.join(UPLOADS_DIR, safeName);
    if (!safeName || !fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Video file not found' });
    }
    res.sendFile(filePath);
});

// Generate a 9:16 vertical YouTube Short MP4 from Title + Description
app.post('/api/youtube/generate-short', async (req, res) => {
    try {
        const { title, description, voice } = req.body;
        if (!title && !description) {
            return res.status(400).json({ error: 'Title or description is required to generate a Short.' });
        }

        const result = await shortGeneratorService.generateShortVideo({
            title: title || description.split('\n')[0],
            description: description || title,
            outputDir: UPLOADS_DIR,
            voice
        });

        res.status(201).json({
            ...result,
            previewUrl: `${getRequestBaseUrl(req)}/api/uploads/${result.videoFilename}`
        });
    } catch (error) {
        console.error('[ShortGenerator] Error:', error);
        res.status(500).json({ error: error.message || 'Failed to generate Short video' });
    }
});

// Upload a video file for scheduled YouTube publishing
app.post('/api/upload-video', (req, res) => {
    upload.single('video')(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message });
        }
        if (!req.file) {
            return res.status(400).json({ error: 'No video file uploaded' });
        }
        res.status(201).json({
            videoFilename: req.file.filename,
            videoOriginalName: req.file.originalname,
            videoSize: req.file.size,
            videoPath: req.file.path,
            previewUrl: `${getRequestBaseUrl(req)}/api/uploads/${req.file.filename}`
        });
    });
});

// Schedule a new post
app.post('/api/schedule', async (req, res) => {
    try {
        const {
            platform,
            content,
            scheduledDate,
            scheduledTime,
            isPeakTime,
            videoTitle,
            videoPath,
            videoFilename,
            videoOriginalName,
            privacyStatus,
            useYouTubeNativeSchedule,
            autoGenerateShort
        } = req.body;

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
            videoTitle: videoTitle ? videoTitle.trim() : null,
            videoPath: videoPath || null,
            videoFilename: videoFilename || (videoPath ? path.basename(videoPath) : null),
            videoOriginalName: videoOriginalName || null,
            privacyStatus: privacyStatus || 'private',
            autoGenerateShort: autoGenerateShort !== false,
            createdAt: new Date().toISOString()
        };

        // Automatically generate and attach a 9:16 Short if none is attached and autoGenerateShort is enabled
        if (platform === 'YouTube' && !newPost.videoPath && newPost.autoGenerateShort) {
            const generated = await shortGeneratorService.generateShortVideo({
                title: newPost.videoTitle || newPost.content.split('\n')[0],
                description: newPost.content,
                outputDir: UPLOADS_DIR
            });
            newPost.videoPath = generated.videoPath;
            newPost.videoFilename = generated.videoFilename;
            newPost.videoOriginalName = generated.videoOriginalName;
            newPost.autoGeneratedShort = true;
            newPost.shortDurationSec = generated.durationSec;
        }

        // Optional: upload immediately to YouTube with native publishAt scheduling
        if (platform === 'YouTube' && useYouTubeNativeSchedule) {
            const ytResult = await youtubeService.uploadVideoToYouTube({
                videoPath: newPost.videoPath,
                title: newPost.videoTitle,
                description: newPost.content,
                privacyStatus: newPost.privacyStatus,
                publishAt: scheduledDateTime
            });
            cleanupLocalVideo(newPost.videoPath);
            newPost.youtubeVideoId = ytResult.videoId;
            newPost.publishedUrl = ytResult.url;
            newPost.studioUrl = ytResult.studioUrl;
            newPost.privacyStatus = ytResult.privacyStatus;
            newPost.youtubeNativeScheduled = true;
            newPost.videoPath = null;
            newPost.videoFilename = null;
        }

        const posts = loadScheduledPosts();
        posts.push(newPost);
        saveScheduledPosts(posts);

        res.status(201).json(newPost);
    } catch (error) {
        res.status(500).json({ error: error.message || 'Failed to schedule post', details: error.message });
    }
});

// Batch schedule multiple posts (e.g. from repurposed output)
app.post('/api/schedule/batch', async (req, res) => {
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
                videoTitle: item.videoTitle ? item.videoTitle.trim() : (item.platform === 'YouTube' ? item.content.trim().split('\n')[0].slice(0, 95) : null),
                privacyStatus: item.privacyStatus || 'private',
                autoGenerateShort: item.platform === 'YouTube' ? item.autoGenerateShort !== false : false,
                createdAt: new Date().toISOString()
            };

            if (postObj.platform === 'YouTube' && postObj.autoGenerateShort && !item.videoPath) {
                try {
                    const generated = await shortGeneratorService.generateShortVideo({
                        title: postObj.videoTitle || postObj.content.split('\n')[0],
                        description: postObj.content,
                        outputDir: UPLOADS_DIR
                    });
                    postObj.videoPath = generated.videoPath;
                    postObj.videoFilename = generated.videoFilename;
                    postObj.videoOriginalName = generated.videoOriginalName;
                    postObj.autoGeneratedShort = true;
                    postObj.shortDurationSec = generated.durationSec;
                } catch (genErr) {
                    console.warn('[Batch] Short auto-generation deferred:', genErr.message);
                }
            }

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
app.put('/api/schedule/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const {
            platform,
            content,
            scheduledDate,
            scheduledTime,
            status,
            isPeakTime,
            videoTitle,
            videoPath,
            videoFilename,
            videoOriginalName,
            privacyStatus,
            autoGenerateShort
        } = req.body;

        const posts = loadScheduledPosts();
        const index = posts.findIndex(p => p.id === id);

        if (index === -1) {
            return res.status(404).json({ error: 'Post not found' });
        }

        const existing = posts[index];
        const updatedDate = scheduledDate || existing.scheduledDate;
        const updatedTime = scheduledTime || existing.scheduledTime;
        const scheduledDateTime = (updatedDate && updatedTime) 
            ? new Date(`${updatedDate}T${updatedTime}:00`).toISOString() 
            : existing.scheduledDateTime;

        if (videoPath && existing.videoPath && videoPath !== existing.videoPath) {
            cleanupLocalVideo(existing.videoPath);
        }

        const nextPlatform = platform || existing.platform;
        const nextContent = content !== undefined ? content.trim() : existing.content;
        const nextTitle = videoTitle !== undefined ? videoTitle : existing.videoTitle;
        let nextVideoPath = videoPath !== undefined ? videoPath : existing.videoPath;
        let nextVideoFilename = videoFilename !== undefined ? videoFilename : existing.videoFilename;
        let nextVideoOriginalName = videoOriginalName !== undefined ? videoOriginalName : existing.videoOriginalName;
        const nextAutoGenerate = autoGenerateShort !== undefined ? Boolean(autoGenerateShort) : existing.autoGenerateShort;

        if (nextPlatform === 'YouTube' && !nextVideoPath && nextAutoGenerate) {
            const generated = await shortGeneratorService.generateShortVideo({
                title: nextTitle || nextContent.split('\n')[0],
                description: nextContent,
                outputDir: UPLOADS_DIR
            });
            nextVideoPath = generated.videoPath;
            nextVideoFilename = generated.videoFilename;
            nextVideoOriginalName = generated.videoOriginalName;
        }

        posts[index] = {
            ...existing,
            platform: nextPlatform,
            content: nextContent,
            scheduledDate: updatedDate,
            scheduledTime: updatedTime,
            scheduledDateTime,
            status: status || existing.status,
            isPeakTime: isPeakTime !== undefined ? Boolean(isPeakTime) : existing.isPeakTime,
            videoTitle: nextTitle,
            videoPath: nextVideoPath,
            videoFilename: nextVideoFilename,
            videoOriginalName: nextVideoOriginalName,
            privacyStatus: privacyStatus || existing.privacyStatus,
            autoGenerateShort: nextAutoGenerate,
            publishError: null,
            updatedAt: new Date().toISOString()
        };

        saveScheduledPosts(posts);
        res.json(posts[index]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to update scheduled post', details: error.message });
    }
});

// Publish a post immediately (uploads real video if platform is YouTube)
app.post('/api/schedule/:id/publish', async (req, res) => {
    try {
        const { id } = req.params;
        const updatedPost = await publishPostById(id);

        res.json({
            message: updatedPost.platform === 'YouTube'
                ? 'Video uploaded to YouTube successfully!'
                : 'Post published successfully',
            post: updatedPost
        });
    } catch (error) {
        const status = error.message === 'Post not found' ? 404 : 400;
        res.status(status).json({ error: error.message || 'Failed to publish post' });
    }
});

// Delete a scheduled post
app.delete('/api/schedule/:id', (req, res) => {
    try {
        const { id } = req.params;
        let posts = loadScheduledPosts();
        const target = posts.find(p => p.id === id);

        if (!target) {
            return res.status(404).json({ error: 'Post not found' });
        }

        if (target.videoPath) {
            cleanupLocalVideo(target.videoPath);
        }

        posts = posts.filter(p => p.id !== id);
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
