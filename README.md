# Photoshop自動化

スプレッドシートの商品情報から掲載用CSVを作り、画像を探して加工し、Photoshopでカタログの誌面を生成するツールです。架空の商品データと自作の図形画像で一連の工程を試せます。

## 工程のつながり

| 工程 | 入力 → 出力 | コード |
| --- | --- | --- |
| 0. 掲載案と採用一覧を作る | 商品一覧・ページ枠・既存案 → 利用不可の候補を差し替えた採用一覧と変更履歴 | [Google Apps Script](sheets/plan-catalog.gs)・[前工程の再現手順](docs/workflow.md#掲載案から採用一覧を作る) |
| 1. スプレッドシートから抽出 | 掲載可否・ページ・品番・商品情報 → 画像検索CSVとページごとの誌面CSV。掲載順はページ単位で振り直し | [Google Apps Script](sheets/export-catalog.gs) |
| 2. 画像探しと名前整理 | 品番に対応する画像をサブフォルダーから検索 → ページ別に `product1` から連番で別保存。単独の部分一致検索、JPEGの名前変換も可 | [Python CLI](scripts/collect-images.py) |
| 3. Photoshopで画像加工 | 元画像 → 縦横比を保った縮小、右側の切り抜き、全体と右側の2種出力、JPEG変換、または正方形枠への収まり調整 | [画像加工](scripts/batch-image-variants.jsx)・[正方形調整](batch-fit.jsx) |
| 4. PSDへ文字と画像を流し込む | 誌面CSV・画像・PSD → 商品番号、タイトル、価格などのテキストと、画像を差し替えた新しいPSD | [デモテンプレート作成](scripts/create-demo-template.jsx)・[流し込み](scripts/fill-catalog-psd.jsx) |

掲載の確定と生成結果の確認は人が担当します。追加した掲載案の作成も元シートには書き込まず、採用・差し替え一覧とCSVを出します。[工程の違いと安全策](docs/workflow.md)

## 架空データで試す

0. **掲載案から試す（任意）**： [架空の入力4表と実行手順](docs/workflow.md#掲載案から採用一覧を作る)を使います。P2の利用不可の候補を差し替え、P3の空き枠を設定で指定した別の号から埋めます。次の工程で使うものと同じ見本CSVが出ます。
1. **シートからCSV**： [selected-products.csv](examples/selected-products.csv) を新しいGoogleスプレッドシートにインポートし、拡張機能 → Apps Script に [export-catalog.gs](sheets/export-catalog.gs) を貼り付けます。保存してシートを再読込し、`Catalog tools → Export selected rows` からCSVを取得します。Googleなしで続けるなら [image-search.csv](examples/image-search.csv) と [page-2.csv](examples/page-2.csv) が同じ内容の見本です。
2. **画像をそろえる**：Python 3.9以上で以下を実行します。初回は計画の表示だけ。問題がなければ同じコマンドの末尾に `--apply` を付けます。新しい出力先に `P2/product1.png`、`P2/product2.png`、`P3/product1.png` ができます。Windowsで `python3` がない場合は `py -3` に置き換えます。

   ```sh
   python3 scripts/collect-images.py collect examples/image-search.csv examples/image-library catalog-assets
   ```

3. **画像を加工**：Photoshopの ファイル → スクリプト → その他のスクリプト で `scripts/batch-image-variants.jsx` を選びます。入力に `catalog-assets/P2` を指定して、誌面デモでは `resize` を選び、幅には任意の値を入力します。出力親フォルダーの下に、元画像を変更せず `catalog-resize/product1.png` などを作ります。上下左右の余白をそろえる例は既存の `batch-fit.jsx`（一辺を実行時に指定、元画像は拡大しない）を使います。
4. **誌面を生成**： `scripts/create-demo-template.jsx` を実行し、 `samples/square.png` から2枠のテンプレートPSDを別名保存します。そのPSDを開いた状態で `scripts/fill-catalog-psd.jsx` を実行し、 `page-2.csv`、処理対象に `all`、加工後のフォルダーを選び、テンプレートの枠に収まる画像幅を指定します。元PSDとは別の名前で保存します。加工をせずに試すなら手順2の `P2` を選べます。

![正方形枠に収める処理の模式図](docs/fit-example.svg)

## 確認済みの範囲

Node.js 18以上とPython 3.9以上が必要です。先に `node --version` と `python3 --version`（Windowsでは `py -3 --version` または `python --version`）で、使用するターミナルから両方を呼び出せることを確認してください。Windowsの `python` が Microsoft Store を開くだけの場合は、Pythonをまだ実行できる状態ではありません。

リポジトリのルートで次を実行します。WindowsのPowerShellでも同じコマンドを使えます。

```sh
node --test batch-fit.test.cjs tests/planning.test.cjs tests/workflow.test.cjs
```

架空の商品選抜・差し替え、採用一覧とCSVの生成、Python CLIによる画像の収集まで検証しています。テストでは、CSV出力メニューとダイアログの動作を模擬環境でも確認しています。切り抜き寸法とPSDへの差し込み手順もテストしていますが、Photoshop上で画像を生成した検証ではありません。

- **Google Sheets**：本版のメニューとCSV出力は模擬テストで確認済みです。以前の版では架空データを使った実シートでの出力を確認していますが、本版で実シートへの再反映は行っていません。
- **Photoshop**：現在の検証環境ではPhotoshopにログインできないため、実機での切り抜き・PSD生成・再オープンは未検証です。掲載図は正方形枠に画像を配置する処理を説明した模式図で、Photoshopから書き出した誌面ではありません。
