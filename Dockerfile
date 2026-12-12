FROM node:22-bookworm-slim AS client
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY haulcast ./haulcast
COPY manage.py providers.json ./
COPY --from=client /app/dist/client ./dist/client
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec waitress-serve --listen=0.0.0.0:${PORT} --threads=8 haulcast.wsgi:application"]
