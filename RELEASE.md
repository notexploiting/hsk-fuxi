# HSK Fuxi Reader v0.1.0

First self-hosted release for English-speaking Mandarin learners. Includes six original translated readings, the complete pinned HSK 2.0 vocabulary, word and character lookup, persistent reading positions, FSRS review and eight interface immersion settings.

Generate additional readings with Ollama, Google Gemini, OpenAI or Anthropic Claude. Use local Mandarin voices or configure Azure Speech separately. Provider credentials stay on the server.

Download compose.yaml, then run `docker compose pull` and `docker compose up -d --wait`. Open http://localhost:3000. The Compose file pins 0.1.0, binds to loopback and mounts a persistent volume. See the README for backups and upgrades.
