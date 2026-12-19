# yogi

誰がいつ書いたかのみ暗号化して共有し、本文は本人のみが複合できる日記

## 起動

```bash
cp .dev.vars.example .dev.vars
npm run invite
npm run dev
```

→ <http://localhost:5173>

## 招待コード発行

```bash
npm run invite -- --label friend
```
