:::predict
You change one line of code and rebuild. Docker spends two minutes installing the same dependencies again. Why?
---
The Dockerfile copies *all* the code before it installs dependencies. Docker reuses finished steps until something changes, then redoes everything after that point. Copy the dependency list first, install, and copy the code last.
:::

## An image is a stack of layers

Each instruction that changes files adds a layer. Docker keeps every layer and reuses it if the instruction and its inputs are the same as before.

```
# syntax=docker/dockerfile:1
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

- The dependency list goes in **before** the code, so an ordinary code change skips `npm ci`.
- The **second stage** starts clean. Compilers and source code stay behind.
- `USER node` means a break-in does not start as root.
- `CMD` with square brackets runs the program directly. Read on to see why that matters.

Add a `.dockerignore` with `node_modules`, `.git` and `.env`. It keeps builds quick, and keeps secrets out of the image.

## Shutting down

`docker stop` sends SIGTERM, waits ten seconds and then sends SIGKILL. If you write `CMD node dist/server.js` without brackets, a shell becomes process 1 and may not pass the signal on. Your app never hears it, and requests in progress are cut off.

Two things to do: use the bracket form, and handle SIGTERM in the app by refusing new requests and finishing the open ones.

## Data and networks

```bash
docker network create shop
docker volume create pgdata
docker run -d --name db --network shop -v pgdata:/var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=dev postgres:16
docker run -d --name web --network shop -p 127.0.0.1:3000:3000 \
  -e DATABASE_URL=postgres://postgres:dev@db/postgres my-app
```

- Anything outside a **volume** disappears with the container.
- On a named network, containers find each other by **name**.
- `-p 3000:3000` opens the port on every interface, and Docker writes its own firewall rules that go around `ufw`. Bind to `127.0.0.1` unless you mean to publish it.

:::myth
Deleting a secret in a later step removes it from the image.
---
Every layer is kept. Anyone with the image can open the earlier one. Pass build secrets with `RUN --mount=type=secret,id=npmrc ...`, which leaves nothing behind.
:::

## Tags move

`my-app:latest` is a label that can point to a different image tomorrow. Tag with the Git commit, such as `my-app:3f9c2ab`, and you always know what is running. For base images, pin at least the major version, and rebuild weekly for security fixes.

:::try Shrink an image
1. Write a one-stage Dockerfile for any small app, build it and note the size in `docker images`.
2. Run `docker history IMAGE`. Which layer is the largest?
3. Convert it to two stages. Compare.
4. Change one line of code and rebuild. Which steps say `CACHED`?
5. Run it, then `time docker stop NAME`. If that takes ten seconds, your app is ignoring SIGTERM.
:::

:::quiz
? Why copy package.json before the rest of the code?
- Docker requires it
+ The install step stays cached until dependencies change
- It makes the image smaller
> A changed layer forces every later step to run again.
? docker stop always takes exactly ten seconds. What does that tell you?
- The disk is slow
+ The app does not react to SIGTERM and gets killed
- The network is closing
> Check for the shell form of CMD, then for a missing signal handler.
? Where should database files live?
+ In a volume
- In the image
- In the container's own filesystem
> Images are read-only templates, and a container's own files vanish with it.
:::

