const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');

const STORAGE_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
}
const TOKENS_FILE = path.join(STORAGE_DIR, 'youtube_tokens.json');
const DEFAULT_REDIRECT_URI = 'http://localhost:5000/auth/youtube/callback';

function getMissingEnvVars() {
    const missing = [];
    if (!process.env.YOUTUBE_CLIENT_ID) missing.push('YOUTUBE_CLIENT_ID');
    if (!process.env.YOUTUBE_CLIENT_SECRET) missing.push('YOUTUBE_CLIENT_SECRET');
    return missing;
}

function isYouTubeConfigured() {
    return getMissingEnvVars().length === 0;
}

function createOAuthClient() {
    const clientId = process.env.YOUTUBE_CLIENT_ID;
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
    const redirectUri = process.env.YOUTUBE_REDIRECT_URI || DEFAULT_REDIRECT_URI;

    if (!clientId || !clientSecret) {
        return null;
    }

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

    oauth2Client.on('tokens', (newTokens) => {
        const existing = loadStoredTokens() || {};
        const merged = {
            ...existing,
            tokens: {
                ...(existing.tokens || {}),
                ...newTokens
            },
            updatedAt: new Date().toISOString()
        };
        saveStoredTokens(merged);
    });

    return oauth2Client;
}

function loadStoredTokens() {
    try {
        if (!fs.existsSync(TOKENS_FILE)) return null;
        return JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf-8'));
    } catch (err) {
        console.error('Error loading YouTube tokens:', err.message);
        return null;
    }
}

function saveStoredTokens(data) {
    try {
        fs.writeFileSync(TOKENS_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
        console.error('Error saving YouTube tokens:', err.message);
    }
}

function disconnectYouTube() {
    if (fs.existsSync(TOKENS_FILE)) {
        fs.unlinkSync(TOKENS_FILE);
    }
}

function getAuthUrl() {
    const oauth2Client = createOAuthClient();
    if (!oauth2Client) {
        throw new Error('YouTube OAuth is not configured. Missing YOUTUBE_CLIENT_ID or YOUTUBE_CLIENT_SECRET in server/.env');
    }

    return oauth2Client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: [
            'https://www.googleapis.com/auth/youtube.upload',
            'https://www.googleapis.com/auth/youtube.readonly'
        ]
    });
}

async function handleOAuthCallback(code) {
    const oauth2Client = createOAuthClient();
    if (!oauth2Client) {
        throw new Error('YouTube OAuth is not configured.');
    }

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    let channelTitle = 'Connected YouTube Channel';
    let channelId = null;

    try {
        const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
        const channelRes = await youtube.channels.list({
            part: ['snippet'],
            mine: true
        });
        const channel = channelRes.data.items?.[0];
        if (channel) {
            channelTitle = channel.snippet?.title || channelTitle;
            channelId = channel.id;
        }
    } catch (err) {
        console.warn('Could not fetch YouTube channel profile:', err.message);
    }

    const record = {
        tokens,
        channelTitle,
        channelId,
        connectedAt: new Date().toISOString()
    };
    saveStoredTokens(record);
    return record;
}

function getConnectionStatus() {
    const missing = getMissingEnvVars();
    const configured = missing.length === 0;
    const stored = loadStoredTokens();
    const connected = Boolean(configured && stored && stored.tokens && (stored.tokens.access_token || stored.tokens.refresh_token));

    return {
        configured,
        connected,
        missing,
        redirectUri: process.env.YOUTUBE_REDIRECT_URI || DEFAULT_REDIRECT_URI,
        channelTitle: connected ? stored.channelTitle : null,
        channelId: connected ? stored.channelId : null
    };
}

/**
 * Extract a concise YouTube title and hashtag list from repurposed text if no explicit title was given.
 */
function deriveVideoMetadata(rawContent, explicitTitle) {
    const lines = (rawContent || '').split('\n').map(l => l.trim()).filter(Boolean);
    const titleCandidate = (explicitTitle && explicitTitle.trim()) || lines[0] || 'New Scheduled Video';
    const cleanTitle = titleCandidate.replace(/^#+\s*/, '').slice(0, 95);

    const hashtags = (rawContent || '').match(/#[a-zA-Z0-9_]+/g) || [];
    const tags = hashtags.map(t => t.slice(1)).slice(0, 15);

    return {
        title: cleanTitle,
        description: rawContent || cleanTitle,
        tags
    };
}

/**
 * Upload a video file to the authenticated user's YouTube channel.
 */
async function uploadVideoToYouTube({
    videoPath,
    title,
    description,
    tags = [],
    privacyStatus = 'private',
    publishAt = null
}) {
    if (!isYouTubeConfigured()) {
        throw new Error(`Missing YouTube OAuth config in server/.env: ${getMissingEnvVars().join(', ')}`);
    }

    const stored = loadStoredTokens();
    if (!stored || !stored.tokens) {
        throw new Error('YouTube channel is not connected. Click "Connect YouTube" in the Scheduler first.');
    }

    if (!videoPath || !fs.existsSync(videoPath)) {
        throw new Error('Video file is missing on server. Attach a video (.mp4/.mov/.webm) to publish to YouTube.');
    }

    const oauth2Client = createOAuthClient();
    oauth2Client.setCredentials(stored.tokens);

    const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
    const meta = deriveVideoMetadata(description, title);

    const statusPayload = {
        privacyStatus: privacyStatus || 'private',
        selfDeclaredMadeForKids: false
    };

    // YouTube requires privacyStatus: 'private' when scheduling via publishAt
    if (publishAt && new Date(publishAt) > new Date()) {
        statusPayload.privacyStatus = 'private';
        statusPayload.publishAt = new Date(publishAt).toISOString();
    }

    const response = await youtube.videos.insert({
        part: ['snippet', 'status'],
        requestBody: {
            snippet: {
                title: meta.title,
                description: meta.description,
                tags: tags.length > 0 ? tags : meta.tags,
                categoryId: '22'
            },
            status: statusPayload
        },
        media: {
            body: fs.createReadStream(videoPath)
        }
    });

    const videoId = response.data.id;
    return {
        videoId,
        url: `https://youtu.be/${videoId}`,
        studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
        title: response.data.snippet?.title || meta.title,
        privacyStatus: response.data.status?.privacyStatus || statusPayload.privacyStatus
    };
}

module.exports = {
    isYouTubeConfigured,
    getAuthUrl,
    handleOAuthCallback,
    getConnectionStatus,
    disconnectYouTube,
    uploadVideoToYouTube,
    deriveVideoMetadata
};
