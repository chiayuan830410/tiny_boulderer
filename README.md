# tiny_boulderer — 抱石小遊戲

像素風網頁小遊戲：拖曳攀岩者的雙手雙腳，在前臂 pump 爆掉之前把抱石路線爬完。tiny_diver 的姊妹作。

玩：https://chiayuan830410.github.io/tiny_boulderer/

- 規格：[SPEC.md](SPEC.md)（所有改動先改規格再改程式）
- 原始碼在 `src/`（TypeScript），瀏覽器載入的是 `js/`（`npm run build` 產生）
- `npm install` → `npm run check`（型別檢查）→ `npm test`（規則測試）→ `npm run e2e`（開瀏覽器實際玩一遍，需要 Chrome）
