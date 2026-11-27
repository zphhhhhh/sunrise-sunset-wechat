FROM node:20-slim

# 安装 Playwright 所需的系统依赖
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation libnss3 libatk-bridge2.0-0 libgtk-3-0 \
    libgbm1 libxss1 libasound2 xvfb \
    && rm -rf /var/lib/apt/lists/*

ENV TZ=Asia/Shanghai
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npx playwright install chromium
COPY . .

CMD ["node", "src/index.js"]
