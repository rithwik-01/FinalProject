# AIRS

AIRS turns a source code repository into navigable documentation. Point it at a repository and it generates a structured wiki with architecture diagrams, then lets you ask questions about the code.

## Features

- **Generated documentation.** Structured wiki pages with Mermaid diagrams, produced from the repository contents.
- **Repository chat.** Ask questions about the code and receive streamed answers grounded in a retrieval index of the repository.
- **Multiple sources.** GitHub, GitLab, Bitbucket and local repositories. Access tokens are supported for private repositories.
- **Background generation.** Wiki generation runs as a task with progress reporting.
- **Project history.** Previously generated wikis are cached and listed on the home page. Cached entries can be deleted.
- **Export.** Download generated wikis.
- **Model flexibility.** Select the generation provider and model per request. Supported providers are Google, OpenAI, OpenRouter, Azure OpenAI, AWS Bedrock, Ollama, DashScope, Anthropic and LiteLLM.
- **Light and dark themes.**

## Architecture

| Component | Technology | Default port |
|-----------|------------|--------------|
| Frontend  | Next.js, React, TypeScript, Tailwind CSS | 3000 |
| API       | Python, FastAPI | 8001 |

Repository data and embeddings are stored under `~/.adalflow`.

## Requirements

- Node.js 20 or later
- Python 3.11 or later and [uv](https://docs.astral.sh/uv/)
- An API key for at least one supported model provider, or a local Ollama installation

## Getting started

### Local development

1. Create a `.env` file in the project root with the keys for your chosen provider:

   ```
   GOOGLE_API_KEY=your_google_api_key
   OPENAI_API_KEY=your_openai_api_key
   ```

2. Start the API:

   ```
   uv run -m api.main
   ```

3. In a second terminal, install dependencies and start the frontend:

   ```
   npm install
   npm run dev
   ```

4. Open http://localhost:3000.

### Docker

```
docker compose up
```

The compose file reads `.env`, exposes ports 3000 and 8001, and persists repository data and logs on the host. A LiteLLM profile is available in `docker-compose-litellm.yml`, and `Dockerfile-ollama-local` provides a build with a local Ollama setup.

## Configuration

### Environment variables

| Variable | Purpose |
|----------|---------|
| `GOOGLE_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `LITELLM_API_KEY` | Provider credentials |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_REGION`, `AWS_ROLE_ARN` | AWS Bedrock credentials |
| `OLLAMA_HOST` | Ollama server URL |
| `OPENROUTER_TIMEOUT` | OpenRouter request timeout in seconds (default 300) |
| `AIRS_EMBEDDER_TYPE` | Embedder to use |
| `AIRS_CONFIG_DIR` | Directory containing custom configuration files |
| `AIRS_MAX_CONCURRENT_RAG` | Limit on concurrent retrieval requests |
| `PORT` | API port (default 8001) |
| `LOG_MAX_SIZE`, `LOG_BACKUP_COUNT` | Log rotation settings |

### Configuration files

Files in `api/config/` control models, embedders and repository filters:

- `generator.json` defines providers and models.
- `embedder.json` defines the embedding model and retrieval settings.
- `repo.json` defines file and directory filters applied when indexing.

## Project layout

```
api/        FastAPI backend: routers, RAG pipeline, model clients, configuration
src/        Next.js frontend: pages, components, hooks, English messages
tests/      Test suite
public/     Static assets
```

## Testing

```
python -m pytest
```

## Contributing

Issues and pull requests are welcome. Please open an issue to discuss significant changes before submitting a pull request.

