# stillroom's docs site: `docs/setup.md` built into a static page by the kit's `kit-docs`, then
# served alone by nginx on port 80. Only the built folder reaches the image that runs.
#
# Built with the repository root as context, because the builder is the kit's and sits
# outside this package; the root's `.dockerignore` keeps dependencies and the local-only
# folders out of that context. In Dokploy: build type Dockerfile, Dockerfile path
# `packages/stillroom/docs/Dockerfile`, build context `.`, and the domain's container port 80.
#
#   docker build -f packages/stillroom/docs/Dockerfile -t stillroom-docs .
#   docker run --rm -p 8080:80 stillroom-docs
#   curl -H 'Accept: text/markdown' http://localhost:8080/   # the page as markdown
#
# The kit's `src/docs-site/site.ts` says how every tool's site is deployed, and why.

# Node as `mise.toml` pins it, and pnpm at the version the lockfile was written by.
FROM node:26.5.0-slim AS build
RUN npm install --global pnpm@10.34.5
WORKDIR /repo
COPY . .
# This tool and what it depends on, the kit among them, from the one lockfile.
RUN pnpm install --frozen-lockfile --filter @tiniestfox/stillroom...
RUN pnpm --filter @tiniestfox/stillroom docs:site

FROM nginx:1.29-alpine
RUN rm -rf /usr/share/nginx/html/*
COPY --from=build /repo/packages/stillroom/docs/dist/ /usr/share/nginx/html/
# The kit's server for every docs site: markdown by `Accept`, and caching by kind of file.
COPY --from=build /repo/packages/kit/src/docs-site/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
