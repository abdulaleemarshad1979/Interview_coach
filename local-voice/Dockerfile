# Mithi Tiny text-to-speech service (CPU). Not built or run in CI: verify with `docker build` before deploying.
FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN grep -v -E '^(torch|faster-whisper)' requirements.txt > tts-requirements.txt \
 && pip install --no-cache-dir -r tts-requirements.txt \
 && pip install --no-cache-dir huggingface_hub \
 && python -m spacy download en_core_web_sm
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download('Oomni/mithi-tiny', local_dir='models/mithi-tiny')"
COPY tts_server.py .
ENV PORT=10000 MALLOC_ARENA_MAX=2 OMP_NUM_THREADS=1
EXPOSE 10000
CMD ["sh", "-c", "python tts_server.py --port ${PORT} --threads 1"]
