# 工程と安全策

## 掲載案から採用一覧を作る

架空のカタログを題材に、候補の選定、空き枠の補充、利用不可の候補の差し替えを試せます。対象号、採用可能な他の号、枠数、グループ、画像ファイル名の接尾辞はサンプル入力から変更できます。

1. 新規のGoogleスプレッドシートを用意し、下のCSVを別々のタブのA1から読み込みます。実データではなく付属のサンプルで試します。
   - `Products`: [商品一覧](../examples/planning-products.csv)
   - `Pages`: [ページ番号・掲載数・グループ（任意）・画像種別](../examples/planning-pages.csv)
   - `Placements`（省略可）: [既存案のページ・枠・商品ID](../examples/planning-placements.csv)
   - `Settings`: [対象の号](../examples/planning-settings.csv)。B1は対象号。B2は補充を許可する以前の号を優先順にカンマ区切りで指定し、空欄なら対象号だけを使用します。
2. 拡張機能 → Apps Scriptに [export-catalog.gs](../sheets/export-catalog.gs) と [plan-catalog.gs](../sheets/plan-catalog.gs) を別ファイルとして保存します。既存のスクリプトと競合しないよう、新規シートを使います。
3. シートを再読込し、`Catalog tools → Plan pages and export CSV` を選びます。採用案 `selected-products.csv`、差し替え履歴 `replacements.csv`、画像検索CSV、ページ別誌面CSVがダウンロード候補になります。採用案は確認用で、元シートには書き込みません。

利用不可の候補は、該当ページのグループ条件を満たす未使用の候補に差し替えます。空き枠も同じ候補リストから埋めます。条件付きのページを先に割り当て、重複や候補不足を検出した場合は不完全なCSVを出力しません。

## スプレッドシートから掲載内容を取り出す

掲載が決まっている場合は、採用済みのCSVから開始できます。画像の接尾辞は `variant` 列に明示し、不要なら空欄にできます。掲載数から接尾辞は推測しません。ページ内の行順を保ち、連番はページが変わると1に戻ります。

## 素材検索と名前の変換を分けて試す

- `collect` は拡張子を除いた完全一致です。ゼロ件・複数件、同じページと枠の重複があれば、コピーの前に止めます。
- `search` は部分一致の検索・コピーです。複数候補が必要な場面向けで、元フォルダーからの相対階層を維持します。
- `rename` はJPEGの元名から新名への対応表（`old,new`）を適用します。元ファイルを削除するのではなく、別名のコピーを作ります。 `examples/rename.csv` は `samples/wide.png` をJPEGへ変換したあと、出力フォルダーを入力にして試せます。
- 3モードとも最初は読み取りだけの計画表示です。 `--apply` でも既存フォルダーを再利用せず、元画像の上書きや削除をしません。途中のI/Oエラー時は部分出力が残るため、新しいフォルダーを指定して再実行してください。
- PSD・TIFFも素材収集対象にできますが、公開版のリサイズ入口はPNG・JPEGのみです。PSD・TIFFを使う場合は先に作業用のPNG・JPEGを書き出してください。

## 画像加工のバリエーション

| モード | 出力 |
| --- | --- |
| `crop-right` | 指定した割合だけ右側を残し、指定幅でPNG |
| `resize` | 切り抜かず指定幅でPNG |
| `both` | 全体と右側の切り抜きを別ファイルのPNGに出力 |
| `jpeg` | 元のピクセル寸法でJPEG |
| `batch-fit.jsx` | 縦横比を維持して正方形枠に中央配置。小さい画像は拡大しない |

画像加工スクリプトは元文書に保存せず、複製から書き出します。出力幅と切り抜き割合は実行時に指定します。全角英数字・ハイフン・アンダーバーは出力名で半角にそろえ、重複は処理前に止めます。

## PSD側の対応

サンプルPSDは用意した素材からスクリプトで作ります。1枠につき `image_01` のようなスマートオブジェクトと、 `number_01`、`title_01`、`subtitle_01`、`price_01`、`time_01` のテキストレイヤーを最上位に用意します。番号部分を枠の連番に変えれば他のテンプレートにも適用できます。処理はレイヤー・画像を事前確認し、テキスト差し替えと画像差し替えを同じ複製に適用して別名保存します。外部の素材や第三者のテンプレートは同梱していません。

## 後続工程との境界

このリポジトリはPhotoshopでの誌面生成までを扱います。[Illustrator自動化](https://github.com/hugintaso/illustrator-automation) は別の作品です。校正や印刷入稿は対象外です。

## PSDの差し替えモード

`all`、`text`、`images` で差し替える対象を選べます。公開サンプルではリポジトリに付属する図形素材とテンプレート生成スクリプトだけを使います。

## Photoshop実機の確認手順

以下は公開サンプルだけを使う確認手順です。実施済みの結果ではありません。Photoshopの製品版を起動できる環境で、新しい作業フォルダーを使います。スクリプトは同梱の補助ファイルと同じフォルダーに置いたまま実行してください。

1. リポジトリのルートから `python3 scripts/collect-images.py collect examples/image-search.csv examples/image-library catalog-assets --apply` を実行します。WindowsでPythonランチャーを使う場合は `python3` を `py -3` に置き換えます。入力はサンプルCSV、出力は `P2/product1.png`（横長）、`P2/product2.png`（縦長）、`P3/product1.png`（正方形）です。以下ではP2を使います。
2. Photoshopの「ファイル → スクリプト → その他のスクリプト」から `scripts/batch-image-variants.jsx` を実行します。入力を `catalog-assets/P2`、出力先を新しい作業フォルダーにして、`resize` を選び、任意の幅を入力します。指定した幅のPNGが2枚、`catalog-resize` にできれば合格です。`crop-right` を試す場合は、幅と保持する割合を任意に指定し、右側だけが残ることを確認します。
3. `scripts/create-demo-template.jsx` で `samples/square.png` を選び、`catalog-template.psd` として保存します。保存したPSDを開き、`scripts/fill-catalog-psd.jsx` を実行します。`examples/page-2.csv` → `all` → `catalog-resize` → 新しい `catalog-page-2.psd` → テンプレートの各枠に収まる幅の順に指定します。
4. 生成したPSDを開き、1枠目が「P-001 / Sky, wide」、2枠目が「P-002 / Tall coral」で、横長・縦長の画像が正しい枠に指定した画像幅で入っていれば合格です。サブタイトル・価格・時間もCSVと照合します。元のテンプレートを開き直し、仮のテキストと画像が変わっていないことも確認します。検証記録にはPhotoshopのバージョン、OS、切り抜き・生成・再オープン各段階の成否を残します。
