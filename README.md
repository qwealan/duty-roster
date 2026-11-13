# C4 更表自動填補 Web App

## 功能

1. **上傳初始 Excel**（與原本 duty roster 格式相近即可）
2. **一鍵運算填補**空白更期，並盡量符合以下規則：
   - 每日必要人手：**3A + 2P + 1N**
   - **N 後的一天必須為 O**
   - **FU 日子額外需要 1 人 D**
   - LEUNG Hoi Yan 不計入人手
   - 保留原有 AL / ML / DE / HAO / AO / D5 / ss 等特殊更
3. **下載**填好的新 Excel（含 Shift Summary）

## 使用方式

### 方法一：直接開 HTML（最簡單）

用瀏覽器打開 `index.html` 即可（建議用 Chrome / Edge）。

因為使用了 CDN（Tailwind + SheetJS），需要網路連線。

### 方法二：本地伺服器

```bash
cd duty_roster_webapp
python3 -m http.server 8080
```

然後瀏覽器打開 http://localhost:8080

## 檔案說明

| 檔案 | 說明 |
|------|------|
| `index.html` | 主畫面 |
| `scheduler.js` | 更表排程演算法 |
| `app.js` | 上傳 / 解析 / 下載邏輯 |

## 注意

- 演算法會盡力滿足人手要求，但若原有假期（AL/ML）過多，個別日子可能仍會短欠，系統會提示。
- 下載的 Excel 為精簡格式，顏色需在 Excel 內自行套用或使用先前產生的完整版作為參考。
