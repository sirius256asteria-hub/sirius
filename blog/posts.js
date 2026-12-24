/*
  ブログ記事の一覧 (タグと検索のデータ元)
  ------------------------------------------------------------
  記事を追加したら, ここに 1 件追記するだけで
  ・ブログ一覧 (/blog/) の一覧・タグ絞り込み・検索
  ・記事ページ上部のタグ表示
  に反映されます.

  url     : 記事のパス (先頭と末尾に / )
  date    : 公開日 (YYYY-MM-DD)
  tags    : タグ (いくつでも. 表記ゆれに注意)
  summary : 一覧に出す短い説明 (省略可)
*/
/*
  いいね・コメント (giscus: GitHub Discussions を使う. GitHub ログインが必要)
  ------------------------------------------------------------
  https://giscus.app/ja で表示される repo / repoId / category / categoryId を
  下に書き写すと, 各記事とブログ一覧の下に「いいね・コメント」欄が出ます.
  空欄のあいだは欄を表示しません.
*/
window.BLOG_CONFIG = {
  // いいね: Worker の /api/likes を使う (未設置なら自動で非表示). 使わないときは endpoint: ""
  likes: { endpoint: "/api/likes" },
  giscus: {
    repo: "",          // 例: "sirius256asteria/sirius"
    repoId: "",        // 例: "R_kgDO..."
    category: "",      // 例: "Comments"
    categoryId: ""     // 例: "DIC_kwDO..."
  }
};

window.BLOG_POSTS = [
  {
    url: "/blog/4/",
    title: "物理リテラシーと数学力チャレンジ，略して物理チャレンジ (JPhO) のすゝめ",
    date: "2026-12-24",
    tags: ["物理", "JPhO", "競技科学AdC"],
    summary: "物理チャレンジの概要を説明します．記事本文の通り，受験としても有利なので全人類挑戦しましょう．"
  },
  {
    url: "/blog/3/",
    title: "JPhO'26 体験記",
    date: "2026-12-20",
    tags: ["物理", "JPhO"]
  },
  {
    url: "/blog/old-jpho25/",
    title: "JPhO'25 体験記",
    date: "2025-09-05",
    tags: ["物理", "体験記", "JPhO"],
    summary: "JPhO'25の体験記．noteに公開したものの再掲．"
  },
  {
    url: "/blog/1/",
    title: "#1 HPを作成しました",
    date: "2026-07-06",
    tags: ["開発", "HP"],
    summary: "HP作成の動機と運用方針."
  },
  {
    url: "/blog/2/",
    title: "#2 OSC038 Writer感想記",
    date: "2026-11-17",
    tags: ["物理", "体験記", "OSC", "作問"],
    summary: "Online Science Contest 038 の各問題の作問時の話と反省."
  }
];
