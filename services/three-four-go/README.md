# 3-4-Go! race service

The Store runs the original lobby and records Worker from Playground 95 on the self-hosted workerd runtime. It serves HTTPS and WebSocket traffic under `https://cld-store.dekimdev.ru/v1/three-four-go/`. The Store's reverse proxy forwards this path to port 8787 in the race service container. The worker stores active lobbies and global time records in its own SQLite data directory.

From the SDK root, build the image with:

```sh
docker build -f services/three-four-go/Dockerfile -t cld-three-four-go .
docker run --rm -p 127.0.0.1:8787:8787 \
  -v cld-three-four-go-data:/var/lib/three-four-go cld-three-four-go
curl http://127.0.0.1:8787/health
```

Set `VITE_THREE_FOUR_GO_SERVER=http://127.0.0.1:8787` when building a client to test against this instance. A blank value enables solo play. CLD/OS hosts allow only the production Store race endpoint inside the sandboxed game window.

The Worker source comes from [3-4-Go! in Playground 95](https://github.com/lassedtu/playground-95/tree/3ff485bc5cf44d6557051f8492ea5e0eb11450e7/workers/three-four-go).
