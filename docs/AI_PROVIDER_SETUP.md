# AI Provider Setup Guide

Configure AI providers for automatic highlight detection.

## Supported Providers

| Provider | Free Tier | Cost (After Free) | Best For |
|----------|-----------|-------------------|----------|
| **Google Gemini** | 1.5M tokens/day | $0.075/1M tokens (Flash) | General purpose, recommended |
| **OpenAI** | None | $0.15/1M tokens (gpt-4o-mini) | High quality, structured output |
| **Custom** | Varies | Varies | Self-hosted, privacy-sensitive |

---

## Google Gemini Setup (Recommended)

### 1. Get API Key

1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Sign in with Google account
3. Click **Create API Key**
4. Select project (or create new)
5. Copy the API key (starts with `AIza...`)

### 2. Configure in Extension

1. Open extension popup → **Settings** tab
2. **AI Provider** section:
   - Provider: `Google Gemini`
   - Model: `gemini-1.5-flash` (or `gemini-1.5-pro` for higher quality)
   - API Key: Paste your key
   - Enabled: ✅ Checked
3. Click **Test** button
4. Should show "Connection successful!"

### 3. Model Options

| Model | Speed | Quality | Cost (per 1M tokens) | Context Window |
|-------|-------|---------|---------------------|----------------|
| `gemini-1.5-flash` | Fast | Good | $0.075 input / $0.30 output | 1M tokens |
| `gemini-1.5-pro` | Medium | Excellent | $1.25 input / $5.00 output | 2M tokens |

**Recommendation**: Use `gemini-1.5-flash` for highlight detection - fast and cost-effective.

### 4. Quota Limits (Free Tier)

- **Requests per minute**: 15 RPM
- **Tokens per minute**: 1M TPM
- **Tokens per day**: 1.5M TPD

---

## OpenAI Setup

### 1. Get API Key

1. Go to [OpenAI Platform](https://platform.openai.com/api-keys)
2. Sign in / Create account
3. Click **Create new secret key**
4. Name it (e.g., "YouTube AI Clip Maker")
5. Copy the key (starts with `sk-...`)

### 2. Configure in Extension

1. Open extension popup → **Settings** tab
2. **AI Provider** section:
   - Provider: `OpenAI`
   - Model: `gpt-4o-mini` (recommended) or `gpt-4o`
   - API Key: Paste your key
   - Base URL: Leave empty (uses `https://api.openai.com/v1`)
   - Enabled: ✅ Checked
3. Click **Test** button
4. Should show "Connection successful!"

### 3. Model Options

| Model | Speed | Quality | Cost (per 1M tokens) | Context Window |
|-------|-------|---------|---------------------|----------------|
| `gpt-4o-mini` | Fast | Good | $0.15 input / $0.60 output | 128K tokens |
| `gpt-4o` | Medium | Excellent | $5.00 input / $15.00 output | 128K tokens |

### 4. Billing

OpenAI requires prepaid credits. Set up billing at [OpenAI Billing](https://platform.openai.com/settings/organization/billing).

---

## Custom Provider Setup

For self-hosted models (Ollama, LM Studio, etc.) or compatible endpoints.

### 1. Requirements

- OpenAI-compatible `/chat/completions` endpoint
- Supports `model`, `messages`, `temperature`, `max_tokens` parameters
- Returns standard OpenAI response format

### 2. Configure in Extension

1. Open extension popup → **Settings** tab
2. **AI Provider** section:
   - Provider: `Custom`
   - Model: Model identifier (e.g., `llama3`, `mistral`)
   - API Key: Your custom auth token (or leave empty if no auth)
   - Base URL: Your endpoint (e.g., `http://localhost:11434/v1`)
   - Enabled: ✅ Checked
3. Click **Test** button

### 3. Example: Ollama (Local)

```bash
# Install Ollama
curl -fsSL https://ollama.com/install.sh | sh

# Pull a model
ollama pull llama3

# Start server
ollama serve
```

In extension:
- Base URL: `http://localhost:11434/v1`
- Model: `llama3`
- API Key: (leave empty)

### 4. Example: LM Studio

1. Download [LM Studio](https://lmstudio.ai/)
2. Load a model (e.g., Llama 3, Mistral)
3. Start local server (Developer tab → Start Server)
4. Note the URL (usually `http://localhost:1234/v1`)

In extension:
- Base URL: `http://localhost:1234/v1`
- Model: As shown in LM Studio
- API Key: (leave empty or use `lm-studio`)

---

## Provider Comparison

| Feature | Gemini | OpenAI | Custom |
|---------|--------|--------|--------|
| Free Tier | ✅ Generous | ❌ | ✅ (local) |
| Structured Output | Good | Excellent | Varies |
| Latency | Low | Medium | Low (local) |
| Privacy | Google | OpenAI | Full control |
| Setup Complexity | Low | Low | Medium |
| Highlight Quality | Good | Excellent | Varies |

---

## Prompt Engineering

The extension uses optimized prompts for each provider. Custom prompts are not currently supported but the system prompts are:

### System Prompt (Gemini)
```
You are an expert video highlight detector. Analyze the transcript and identify the most engaging moments for short-form clips (15-180 seconds).
Return a JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.
Types: excitement, important_discussion, funny, interesting_statement, emotional_reaction, announcement, high_energy, unexpected_event, educational, other.
```

### System Prompt (OpenAI)
```
You are an expert video highlight detector. Return JSON array of highlights with: id, startMs, endMs, title, description, reason, confidence (0-1), keywords[], highlightType.
```

---

## Troubleshooting

### "Connection failed" on Test

| Issue | Solution |
|-------|----------|
| Invalid API key | Verify key is correct, no extra spaces |
| Network error | Check internet, firewall, proxy |
| Rate limited | Wait and retry, check quota |
| Wrong model | Use exact model name from provider |

### "AI_API_KEY_MISSING" Error

- Ensure API key is entered in Settings
- Check "Enabled" checkbox is ticked
- Reload extension after adding key

### Poor Highlight Quality

- Try different model (Pro/4o vs Flash/4o-mini)
- Adjust **Highlight Sensitivity** in Settings (0.5-0.9)
- Ensure video has captions/transcript available
- Longer videos need higher Max Duration setting

### High Costs

- Use `gemini-1.5-flash` or `gpt-4o-mini`
- Reduce `maxHighlights` in highlight config
- Increase `minConfidence` threshold
- Monitor usage in provider dashboard

---

## Advanced: Prompt Customization

To customize prompts, modify the background script:

1. Edit `extension/src/background/ai-provider.ts`
2. Modify `GeminiProvider.analyzeTranscript()` or `OpenAIProvider.analyzeTranscript()`
3. Rebuild: `npm run build:extension`

---

## Monitoring Usage

### Gemini
- [Google AI Studio Usage](https://makersuite.google.com/app/usage)
- [Cloud Console Quotas](https://console.cloud.google.com/apis/api/generativelanguage.googleapis.com/quotas)

### OpenAI
- [OpenAI Usage](https://platform.openai.com/usage)
- [OpenAI Billing](https://platform.openai.com/settings/organization/billing)

### Custom
- Check your provider's dashboard/logs

---

## Best Practices

1. **Start with Gemini Flash** - Best free tier, good quality
2. **Set budget alerts** - Avoid unexpected charges
3. **Use appropriate model** - Flash/4o-mini for highlights, Pro/4o for complex analysis
4. **Monitor quota** - Free tiers have daily limits
5. **Cache transcripts** - Reduces repeated AI calls for same video
5. **Adjust sensitivity** - Higher = more highlights, lower = fewer but better quality