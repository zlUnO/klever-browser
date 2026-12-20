FROM python:3.12-slim
WORKDIR /app
COPY klever-sync-server.py /app/klever-sync-server.py
ENV KLEVER_SYNC_DATA=/data PORT=8787
VOLUME ["/data"]
EXPOSE 8787
CMD ["python3", "/app/klever-sync-server.py"]
