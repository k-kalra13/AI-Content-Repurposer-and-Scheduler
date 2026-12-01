const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('axios');
const ffmpegPath = require('ffmpeg-static');
const { Resvg } = require('@resvg/resvg-js');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const googleTTS = require('google-tts-api');

const execFileAsync = promisify(execFile);

const FONT_DIR = path.join(__dirname, 'node_modules', 'dejavu-fonts-ttf', 'ttf');
const BOLD_FONT_PATH = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');
const REGULAR_FONT_PATH = path.join(FONT_DIR, 'DejaVuSans.ttf');

const WIDTH = 720;
const HEIGHT = 1280;

const PALETTES = [
    { bg1: '#0f172a', bg2: '#312e81', accent: '#818cf8', pill: '#4f46e5' },
    { bg1: '#111827', bg2: '#1e3a8a', accent: '#38bdf8', pill: '#0284c7' },
    { bg1: '#090d16', bg2: '#3b0764', accent: '#e879f9', pill: '#9333ea' },
    { bg1: '#042f2e', bg2: '#065f46', accent: '#34d399', pill: '#059669' },
    { bg1: '#1c1917', bg2: '#7f1d1d', accent: '#fb7185', pill: '#dc2626' }
];

function escapeXml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/**
 * Strip supplementary-plane emojis/symbols not supported by DejaVu Sans so frames never render missing-glyph boxes.
 */
function sanitizeForFont(text) {
    return String(text || '')
        .replace(/[\u{1F000}-\u{1FFFF}]/gu, '')
        .replace(/[\u{2600}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function stripHashtags(text) {
    return String(text || '')
        .replace(/#[a-zA-Z0-9_]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function wrapLines(text, maxCharsPerLine = 22, maxLines = 7) {
    const words = sanitizeForFont(text).split(' ').filter(Boolean);
    const lines = [];
    let current = '';

    for (const word of words) {
        if (!current) {
            current = word;
        } else if ((current + ' ' + word).length <= maxCharsPerLine) {
            current += ' ' + word;
        } else {
            lines.push(current);
            current = word;
            if (lines.length >= maxLines) break;
        }
    }

    if (current && lines.length < maxLines) {
        lines.push(current);
    }

    return lines;
}

/**
 * Generate a multi-scene YouTube Short script from title + description.
 * Tries Gemini Free Tier -> OpenRouter -> deterministic fallback.
 */
async function buildShortScenes(title, description) {
    const cleanTitle = sanitizeForFont(stripHashtags(title)) || 'Quick Insight';
    const cleanDesc = sanitizeForFont(stripHashtags(description)) || cleanTitle;

    const systemInstruction = `
Turn the user's YouTube Short title and description into 4 punchy vertical-video slides.
Rules:
- Total spoken script should take ~15-30 seconds to read aloud.
- Slide 1 must be a strong scroll-stopping hook.
- Slides 2-3 deliver the core takeaway clearly.
- Slide 4 is a crisp closing insight or call to action.
- Keep each slide caption concise (6-16 words, plain text, no emojis, no hashtags).
- Return ONLY valid JSON with no markdown backticks:
{
  "scenes": [
    { "label": "HOOK", "caption": "...", "spoken": "..." }
  ]
}

Title: ${cleanTitle}
Description: ${cleanDesc}
`.trim();

    // 1. Try Gemini Free Tier if GEMINI_API_KEY is configured
    if (process.env.GEMINI_API_KEY) {
        try {
            const { GoogleGenAI } = require('@google/genai');
            const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
            const resp = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: systemInstruction
            });
            let raw = (resp.text || '').trim();
            raw = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 2) {
                return { scenes: parsed.scenes.slice(0, 5), scriptProvider: 'gemini-2.5-flash' };
            }
        } catch (err) {
            console.warn('[ShortGenerator] Gemini script fallback:', err.message);
        }
    }

    // 2. Try OpenRouter free models if OPENROUTER_API_KEY is configured
    if (process.env.OPENROUTER_API_KEY) {
        try {
            const resp = await axios.post(
                'https://openrouter.ai/api/v1/chat/completions',
                {
                    route: 'fallback',
                    models: [
                        'google/gemma-4-26b-a4b-it:free',
                        'google/gemma-4-31b-it:free',
                        'liquid/lfm-2.5-2.6b:free'
                    ],
                    messages: [{ role: 'user', content: systemInstruction }]
                },
                {
                    headers: {
                        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 15000
                }
            );
            let raw = (resp.data?.choices?.[0]?.message?.content || '').trim();
            raw = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 2) {
                return { scenes: parsed.scenes.slice(0, 5), scriptProvider: 'openrouter-free' };
            }
        } catch (err) {
            console.warn('[ShortGenerator] OpenRouter script fallback:', err.message);
        }
    }

    // 3. Deterministic zero-API-key scene builder (always works)
    const sentences = cleanDesc
        .split(/(?<=[.!?])\s+/)
        .map(s => s.trim())
        .filter(Boolean);

    const scenes = [];
    scenes.push({
        label: 'HOOK',
        caption: cleanTitle,
        spoken: cleanTitle
    });

    if (sentences.length === 0) {
        scenes.push({
            label: 'KEY IDEA',
            caption: cleanDesc,
            spoken: cleanDesc
        });
    } else {
        for (let i = 0; i < Math.min(sentences.length, 3); i++) {
            const sentence = sentences[i];
            if (sentence.toLowerCase() === cleanTitle.toLowerCase() && sentences.length > 1) {
                continue;
            }
            scenes.push({
                label: i === 0 ? 'INSIGHT' : `POINT ${i + 1}`,
                caption: sentence,
                spoken: sentence
            });
        }
    }

    if (scenes.length < 2) {
        scenes.push({
            label: 'TAKEAWAY',
            caption: cleanDesc,
            spoken: cleanDesc
        });
    }

    scenes.push({
        label: 'TAKEAWAY',
        caption: 'Subscribe for more quick insights.',
        spoken: 'Subscribe for more quick insights.'
    });

    return { scenes: scenes.slice(0, 5), scriptProvider: 'built-in-formatter' };
}

/**
 * Synthesize spoken narration across Windows, macOS, and Linux.
 */
async function synthesizeVoiceover(spokenText, tempDir, voice = 'en-US-AndrewMultilingualNeural') {
    const text = sanitizeForFont(spokenText).slice(0, 1200) || 'Quick update.';

    // 1. Try google-tts-api (fast, reliable cross-platform HTTP TTS)
    try {
        const lang = voice && voice.startsWith('en-GB') ? 'en-GB' : voice && voice.startsWith('en-IN') ? 'en-IN' : 'en';
        const chunks = await googleTTS.getAllAudioBase64(text, {
            lang,
            slow: false,
            host: 'https://translate.google.com',
            timeout: 10000
        });
        if (Array.isArray(chunks) && chunks.length > 0) {
            const mp3Path = path.join(tempDir, 'gtts_voiceover.mp3');
            const buffers = chunks.map(c => Buffer.from(c.base64, 'base64'));
            fs.writeFileSync(mp3Path, Buffer.concat(buffers));
            if (fs.statSync(mp3Path).size > 200) {
                return { audioPath: mp3Path, ttsProvider: 'google-tts' };
            }
        }
    } catch (err) {
        console.warn('[ShortGenerator] google-tts-api fallback:', err.message);
    }

    // 2. Fallback to MsEdgeTTS
    try {
        const tts = new MsEdgeTTS();
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioFilePath } = await tts.toFile(tempDir, text);
        tts.close();
        if (audioFilePath && fs.existsSync(audioFilePath) && fs.statSync(audioFilePath).size > 200) {
            return { audioPath: audioFilePath, ttsProvider: 'msedge-tts' };
        }
    } catch (err) {
        console.warn('[ShortGenerator] MsEdgeTTS fallback:', err.message);
    }

    return { audioPath: null, ttsProvider: 'silent-track' };
}

/**
 * Probe media duration in seconds using ffmpeg-static (works without ffprobe).
 */
async function getAudioDurationSeconds(audioPath) {
    if (!audioPath || !fs.existsSync(audioPath)) return null;

    try {
        await execFileAsync(ffmpegPath, ['-i', audioPath]);
    } catch (err) {
        const stderr = String(err.stderr || err.message || '');
        const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
        if (match) {
            const hours = parseInt(match[1], 10);
            const mins = parseInt(match[2], 10);
            const secs = parseFloat(match[3]);
            return hours * 3600 + mins * 60 + secs;
        }
    }
    return null;
}

/**
 * Render a crisp 720x1280 9:16 PNG slide using @resvg/resvg-js + bundled DejaVuSans TTF fonts.
 */
function renderSlidePng(scene, index, total, title, outputPngPath) {
    const palette = PALETTES[index % PALETTES.length];
    const headerTitle = wrapLines(title, 34, 2);
    const bodyLines = wrapLines(scene.caption, 20, 7);

    const fontSize = bodyLines.length <= 3 ? 52 : bodyLines.length <= 5 ? 44 : 38;
    const lineHeight = Math.round(fontSize * 1.32);
    const totalBodyHeight = bodyLines.length * lineHeight;
    const startY = Math.round(HEIGHT / 2 - totalBodyHeight / 2 + fontSize * 0.4);

    const progressWidth = Math.round(((index + 1) / total) * (WIDTH - 120));
    const slideLabel = escapeXml((scene.label || `PART ${index + 1}`).toUpperCase());

    const headerSvg = headerTitle.map((line, i) => `
        <text x="360" y="${215 + i * 34}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="24" fill="#cbd5e1" opacity="0.9">
            ${escapeXml(line)}
        </text>
    `).join('');

    const bodySvg = bodyLines.map((line, i) => `
        <text x="360" y="${startY + i * lineHeight}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="${fontSize}" fill="#ffffff">
            ${escapeXml(line)}
        </text>
    `).join('');

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bg1}" />
      <stop offset="100%" stop-color="${palette.bg2}" />
    </linearGradient>
    <radialGradient id="glow1" cx="25%" cy="20%" r="55%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="glow2" cx="80%" cy="82%" r="50%">
      <stop offset="0%" stop-color="${palette.pill}" stop-opacity="0.32" />
      <stop offset="100%" stop-color="${palette.pill}" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)" />
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow1)" />
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow2)" />

  <!-- Top Pill Badge -->
  <rect x="235" y="110" width="250" height="44" rx="22" fill="${palette.pill}" opacity="0.92" />
  <text x="360" y="139" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="20" fill="#ffffff" letter-spacing="1.5">
    ${slideLabel} • ${index + 1}/${total}
  </text>

  <!-- Title Context -->
  ${headerSvg}

  <!-- Central Caption Card -->
  <rect x="44" y="330" width="632" height="680" rx="36" fill="#0f172a" fill-opacity="0.42" stroke="${palette.accent}" stroke-opacity="0.35" stroke-width="2" />
  ${bodySvg}

  <!-- Bottom Progress Bar -->
  <rect x="60" y="1130" width="600" height="10" rx="5" fill="#ffffff" fill-opacity="0.18" />
  <rect x="60" y="1130" width="${progressWidth}" height="10" rx="5" fill="${palette.accent}" />
  <text x="360" y="1185" text-anchor="middle" font-family="DejaVu Sans" font-weight="400" font-size="20" fill="#94a3b8">
    #Shorts
  </text>
</svg>`.trim();

    const resvg = new Resvg(svg, {
        fitTo: { mode: 'width', value: WIDTH },
        font: {
            fontFiles: [BOLD_FONT_PATH, REGULAR_FONT_PATH],
            loadSystemFonts: false,
            defaultFontFamily: 'DejaVu Sans'
        }
    });

    const pngBuffer = resvg.render().asPng();
    fs.writeFileSync(outputPngPath, pngBuffer);
}

/**
 * Generate a complete 9:16 vertical MP4 Short from Title + Description and save it into outputDir.
 */
async function generateShortVideo({ title, description, outputDir, voice }) {
    if (!ffmpegPath) {
        throw new Error('FFmpeg static binary not available.');
    }

    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const jobId = `short-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempDir = path.join(outputDir, `tmp-${jobId}`);
    fs.mkdirSync(tempDir, { recursive: true });

    try {
        // 1. Generate scene breakdown
        const { scenes, scriptProvider } = await buildShortScenes(title, description);

        // 2. Synthesize spoken voiceover
        const fullSpoken = scenes.map(s => s.spoken || s.caption).join('. ');
        const { audioPath, ttsProvider } = await synthesizeVoiceover(fullSpoken, tempDir, voice);

        // 3. Calculate per-scene durations matching voiceover length
        const audioDuration = await getAudioDurationSeconds(audioPath);
        const totalDuration = Math.max(Math.min((audioDuration ? audioDuration + 0.6 : scenes.length * 4), 58), scenes.length * 2.5);

        const wordWeights = scenes.map(s => Math.max(3, (s.spoken || s.caption || '').split(/\s+/).length));
        const totalWeight = wordWeights.reduce((sum, w) => sum + w, 0);
        const durations = wordWeights.map(w => Math.max(2, Number(((w / totalWeight) * totalDuration).toFixed(2))));

        // 4. Render 9:16 PNG frames
        const pngPaths = [];
        for (let i = 0; i < scenes.length; i++) {
            const pngPath = path.join(tempDir, `slide_${i}.png`);
            renderSlidePng(scenes[i], i, scenes.length, title || 'YouTube Short', pngPath);
            pngPaths.push(pngPath);
        }

        // 5. Assemble MP4 with ffmpeg-static
        const outputFilename = `${jobId}.mp4`;
        const outputPath = path.join(outputDir, outputFilename);

        const args = ['-y'];
        for (let i = 0; i < pngPaths.length; i++) {
            args.push('-framerate', '2', '-loop', '1', '-t', String(durations[i]), '-i', pngPaths[i]);
        }

        const audioInputIndex = pngPaths.length;
        if (audioPath) {
            args.push('-i', audioPath);
        } else {
            args.push('-f', 'lavfi', '-t', String(totalDuration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
        }

        const concatInputs = pngPaths.map((_, i) => `[${i}:v]scale=${WIDTH}:${HEIGHT},setsar=1[v${i}]`).join(';');
        const concatStreams = pngPaths.map((_, i) => `[v${i}]`).join('');
        const filterComplex = `${concatInputs};${concatStreams}concat=n=${pngPaths.length}:v=1:a=0,format=yuv420p[v]`;

        args.push(
            '-filter_complex', filterComplex,
            '-map', '[v]',
            '-map', `${audioInputIndex}:a`,
            '-r', '24',
            '-threads', '2',
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-tune', 'stillimage',
            '-crf', '24',
            '-c:a', 'aac',
            '-b:a', '128k',
            '-shortest',
            '-movflags', '+faststart',
            outputPath
        );

        await execFileAsync(ffmpegPath, args, { maxBuffer: 10 * 1024 * 1024 });

        const stats = fs.statSync(outputPath);
        const safeTitle = (title || 'youtube-short')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 40) || 'youtube-short';

        return {
            videoFilename: outputFilename,
            videoOriginalName: `${safeTitle}-short.mp4`,
            videoSize: stats.size,
            videoPath: outputPath,
            durationSec: Number(durations.reduce((a, b) => a + b, 0).toFixed(1)),
            sceneCount: scenes.length,
            scriptProvider,
            ttsProvider,
            scenes
        };
    } finally {
        try {
            fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (err) {
            console.warn('[ShortGenerator] Temp cleanup warning:', err.message);
        }
    }
}

module.exports = {
    generateShortVideo
};
