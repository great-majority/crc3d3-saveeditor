# CUSTOM ROMANCE CITY 3D3 SAVE EDITOR

『[CUSTOM ROMANCE CITY 3D3](https://crc3d3.jp/city.html)』のセーブデータをブラウザ内で編集するツールです。キャラクターのステータスやスキルを変更できます。

[セーブデータエディタを開く（GitHub Pages）](https://great-majority.github.io/crc3d3-saveeditor/)

## ローカルで動かすには

npmをインストールして、

```sh
npm ci
npm run build
```

とすれば動かせます。

ブラウザで `dist/index.html` を開き、ゲームの `SaveData` フォルダーから `.save` ファイルを選びます。編集後は「編集済みセーブを保存」でダウンロードします。

## セーブデータの形式

1つの `.save` は、複数のファイルをフォルダー構造でまとめたゲーム独自のアーカイブです。末尾の索引に、各ファイルの名前、開始位置、バイト数が記録されています。

主人公のステータスは `gameplay/player/status_*.dat`、ヒロインのステータスは `gameplay/maid/status_*.dat`、外見のプリセットは `common/*.preset` に入っています。ステータスの保存形式は MessagePack で、LZ4 で圧縮されている場合もあります。
