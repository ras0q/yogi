# yogi

誰がいつ書いたかのみ暗号化して共有し、本文は本人のみが複合できる日記

## 起動

```bash
docker compose up --build
```

→ <http://localhost:3000>

## 招待コード発行

```bash
docker compose exec app npm run invite -- --label friend
```
