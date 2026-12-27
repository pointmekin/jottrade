# The JotTrade server for your own computer. The guide: docs/self-hosting.md

# The output is JavaScript only, so one build serves each processor.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
WORKDIR /app
COPY .bun-version ./
RUN npm install --global "bun@$(cat .bun-version)"
COPY package.json bun.lock ./
# Without the limit, the network of a small virtual machine can lose connections, and the install waits.
RUN bun install --frozen-lockfile --network-concurrency=16
COPY . .
# Outside the image, Nitro can select another preset from the environment.
ENV NITRO_PRESET=node-server
# On a computer with 4 GB, Node allows itself 2 GB, and the build needs more.
# A build container has no IPv6 address, so "localhost" must be IPv4, or the build cannot read
# the landing page from its own server, and it continues without the page.
ENV NODE_OPTIONS="--max-old-space-size=3072 --dns-result-order=ipv4first"
RUN bun run build \
	&& bun scripts/verify/check-client-bundle.ts .output/public .output/server \
	&& bun build scripts/docker/start.ts --target=node --outfile=start.mjs

FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/pointmekin/jottrade" \
	org.opencontainers.image.licenses="AGPL-3.0-only"
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATABASE_DRIVER=pg
COPY --from=build /app/.output ./.output
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/start.mjs /app/LICENSE ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=3 \
	CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "start.mjs"]
