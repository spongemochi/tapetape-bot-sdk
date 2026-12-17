# 部署到服务器 / deploy to a server:
#   docker build -t {{SLUG}} .
#   docker run -d --restart unless-stopped --env-file .env -v $(pwd)/.data:/app/.data --name {{SLUG}} {{SLUG}}
# .data 挂在外面，重建容器 bot 身份也不会变 / mount .data so the bot keeps its identity across rebuilds
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts
COPY . .
CMD ["node", "bot.mjs"]
