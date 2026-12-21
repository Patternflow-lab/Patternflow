# 첫 화면 바퀴

patternflow.work 첫 화면(`/`)을 다듬는 바퀴예요. 한 바퀴는 PR 하나예요. 포크 `Patternflow-lab/Patternflow` 의 `home` 브랜치로 PR 을 내고, `[DONE]` 을 달면 총괄이 머지해요. 한 번에 한 바퀴가 돌고, 한 바퀴는 첫 화면 전체를 한 번 다 고치는 판이에요. 앞 바퀴가 머지되면 다음 바퀴가 그 결과를 새로 보고 또 다 고쳐요.

총괄이 붙이는 일꾼 규칙이 먼저예요. 이 파일은 거기에 이 바퀴에만 있는 것을 더해요. 둘이 어긋나면 일꾼 규칙을 따르고, 어긋난 곳을 PR 본문 「가정」에 적어요.

12월 22일에 `home` 을 원래 레포 `main` 으로 다시 맞췄어요. 지금 patternflow.work 에 떠 있는 첫 화면이에요. 1바퀴부터 17바퀴까지의 결과에서 창작자가 고를 것을 고르고, 12월 12일 밤부터 직접 더 고친 판이에요. 17바퀴까지의 `home` 은 기록에만 남아 있고, 그 배치로 되돌리지 않아요. 18바퀴부터는 이 판 위에서 완성도를 끝까지 올려요. 구성을 다시 짜는 바퀴가 아니에요.

결과는 `home` 에만 쌓여요. patternflow.work 에는 창작자가 보고 고른 뒤에 올라가요. 이 파일과 `incoming/`, `.claude/` 는 원래 레포로 가지 않아요.

## 무엇을 위해

창작자가 12월 12일에 한 말이에요.

> 이제 좀 웹사이트 첫인상좀 제대로 깔끔하게 수정하고있거든. 막 설명도 조금 정리해서 간단히 올려놨고. 기존에는 정보가 아에 없었거든. 근데 아직 디자인적으로 완성도가 좀 떨어지는거같고, 그래서 패턴플로우가 어떤 브랜드? 인지? 막 생태계 어쩌고 아 어쨋든 뭔가 패턴플로우를 제대로 전달할수있으면 좋겠어.

> 파이허브가 밤새 계속 최소 5에이전트가 계속 보완개선수정 해서 완성도 높은 디자인 뽑아달라는 소리야.

> 근데 다섯개를 동시에 한다고? 그건 너무 과하지 않아? 이건 급하게 할필요 없는데 그냥 한번 하고, 확인하고 개선할거 찾고 또 하고 그렇게 레이아웃 디테일이나 그런거 아주 제대로 맞추게 하는게 낫지 않아? 동시에 하고 합치면 어긋나는곳 분명 있는데

> 아니 근데 그렇게 하나씩 말고.... 어차피 한버에 다 할 수 있잖아. 전부 고치고. 그거에서 또 고칠꺼 또 고치고 그렇게 제대로 해야지... 왜이리 감이 없어. 이건 시간이 급한게 아니고 퀄리티가 중요한건ㄱ데

> 아니아니 큐앤에이도 AI가 계속 잘 만들게 하긴 해줘. 나는 방향 준거고. 뭐 어쨋든 중요한건 디자인임. 딱 인스타(거의 거기서 옴)에서 패턴플로우를 보고 처음 들어온 사람이 이게 어떤거고 극런건 엄청 쉽게 확실히 알 수 있도록. 그리고 그래서 모바일 버전이 더 중요하기도 하긴 해. 그런거 인지하게 넣어줭.

### 누가 오나 — 폰이 먼저예요

들어오는 사람은 거의 Instagram 에서 Patternflow 영상을 보고 처음 온 사람이에요. 그래서 폰으로 와요. **폰 390px 가 먼저이고 데스크톱은 그다음이에요.**

- 판단은 늘 폰 390×844 첫 화면에서 시작해요. 그 사람이 스크롤 한두 번 안에 「이게 무엇이고, 나도 할 수 있구나」 를 아주 쉽게, 확실히 알아야 해요.
- 찾은 것을 고칠 때 폰 첫인상에 닿는 것부터 해요.
- PR 의 첫 사진은 폰 390 이에요. 데스크톱 1440 은 그 아래예요.
- 데스크톱이 깨지지 않는 것은 지켜요. 하지만 둘이 부딪히면 폰을 따라요.

처음 온 사람이 첫 화면에서 셋을 알게 해요.

1. 이게 무엇인지. 오픈소스 LED 신디사이저이고, 노브로 빛을 연주해요.
2. 어떤 브랜드인지. 누구나 직접 만들고, 패턴을 만들어 나누고, 세계의 Patternflow 가 그 패턴을 틀어요. 창작자가 말한 「생태계」예요.
3. 다음에 무엇을 할지. 만들기, 브라우저에서 해 보기, 패턴 만들기예요.

그리고 디자인 완성도예요. 위계, 간격의 규칙, 글자 크기 차례, 폰 배치, 마감이에요.

## 창작자가 정한 것

- **섹션과 차례는 그대로예요.** 히어로, 사진 벽(「Built by hand in … countries」), GitHub 링크와 세 덩어리 글, Use cases, 직접 돌려 보는 노브(`HomeLoop`), 질문, 언론 차례예요. 섹션을 더하거나 빼거나 자리를 바꾸지 않아요.
- **글은 창작자가 다듬은 판이에요.** 세 덩어리 글, Use cases 카드, 질문과 답, 제목과 링크 글까지 문장을 고치지 않아요. 값(서명한 작품 $750, 부품값, 모금액)과 수도 그대로 둬요. 고칠 곳이 보이면 「가정」에 적어요.
- 빌더 말 셋은 남이 쓴 글이라 낱말 하나도 고치지 않아요.
- 히어로에 사기 단추를 넣지 않아요. 「Get One」, 「Build it — GitHub」, 「Every Patternflow plays every pattern we make.」, 「Around 50 people have made one so far.」, 「Four knobs. The pattern answers as you turn them.」 는 창작자가 뺐어요.
- 디자인의 결은 지금 그대로예요. 크림 바탕, 잉크색, 산세리프 제목, 모노 작은 머리말, 가는 선이에요. 새 색, 새 글꼴, 그림자, 둥근 모서리, 그라디언트, 꾸밈 움직임은 넣지 않아요. 바꾸는 것은 크기, 간격, 정렬, 사진 자르기, 덜어내기, 빠르기, 손에 닿는 느낌이에요.
- 사진 벽은 다른 사람이 만든 기기만 보여요. 전시, 판매, 창작자 기기는 넣지 않아요.
- 사진을 새로 만들거나 AI 로 그리지 않아요. 레포에 있는 사진만 써요.

## AI 가 만든 티를 빼요

창작자가 12월 12일 15시 36분에 한 말이에요.

> 그 지금 패턴플로우 웹사이트 첫번째 랜딩페이지 수정하는거 있잖아. 그거 계속 보고있는데 별로 맘에 안드는게.... 디자인이 개선이 안되는거같은데. 이를테면 그 인용문구 그렇게 보이는거 되게 별로거든? 하... 너무 AI가 만든티나고

1바퀴부터 5바퀴(#733~#740)까지는 차례, 로고 띠, 영상 대체 같은 작은 배치를 고쳤어요. 창작자 눈에는 첫 화면이 나아지지 않았어요. 6바퀴부터는 아래를 지켜요.

- 바퀴마다 눈에 보이는 디자인 개선 하나를 크게 해요. 글자, 여백, 사진, 움직임 가운데 하나예요. 작은 배치 고침은 그다음이에요.
- 흔한 랜딩 페이지 꼴은 넣지 않고, 첫 화면에 있으면 걷어 내요. 큰 따옴표나 기울임, 왼쪽 세로줄, 가운데 카드로 꾸민 인용 블록이 첫째예요. 카드 격자, 그라데이션 글자, 이모지 아이콘, 「How it works」 같은 뻔한 소제목도 그래요.
- 주인공은 Patternflow 기기와 패턴이에요. 글로 설명하기보다 사람들이 만든 기기와 켜진 패널을 사진으로 크게 보여요.
- PR 에 고치기 전과 뒤 화면을 같은 폭으로 둬요. 폰 390 이 먼저예요.

## 브랜드를 말할 때

브랜드 말은 `docs/manifesto.md` 와 `README.md` 에서 가져와요. 그 두 문서에 있는 사실과 낱말만 써요. 매니페스토는 `check:human-lock` 이 지키는 글이라 고치지 않고 읽기만 해요. 수(만든 사람 수, 나라 수)는 코드의 데이터에서 세서 쓰고, 센 방법을 PR 에 적어요. `web/src/components/sections/InsideGlobe/builds.ts` 같은 곳이에요.

## 범위

하는 곳은 `/` 의 첫 칸이에요.

- `web/src/components/sections/Hero.tsx`, `HomeOverview.tsx`, `HomeOverview.module.css`, `HomeOverview.test.tsx`
- `web/src/components/sections/HomeLoop.tsx`, `HomeLoop.module.css`, `HomeLoop.test.tsx`
- `web/src/components/sections/RightPanel.tsx` 의 hero 칸
- `web/src/components/layout/Footer.tsx`, `MobileHeader.tsx` 의 모양, `web/src/app/globals.css` 의 hero 와 footer 규칙
- `web/public/press/`

안 하는 것이에요.

- 다른 쪽의 내용. 가이드, 저널, 커뮤니티, Pattern Lab, Build · Pattern · Inside 탭 안의 글과 화면이에요.
- `firmware/`, `shared/`, `hardware/`, `tools/`, `integrations/`, `web/drizzle/`
- `package.json` 과 잠금 파일, 의존성을 더하거나 올리는 일
- 3D 무대와 지구본의 그리기 코드(`components/3d/`, `InsideGlobe/` 의 안내 글 밖)
- `check:human-lock` 이 지키는 글(README 의 세 절, 저널, 릴리스 노트, 매니페스토)
- `AGENTS.md`, `CLAUDE.md`, `.github/`, `.claude/`, `CHANGELOG.md`
- `incoming/HOME.md` 는 고치지 않아요.

## 한 바퀴의 꼴 — 전부 고치고, 또 보고, 또 고쳐요

시간은 급하지 않아요. 퀄리티가 먼저예요. 한 바퀴는 한 가지가 아니라 **첫 화면 전체를 한 번 다 고치는 판**이에요. PR 이 커도 돼요.

1. **보기.** `home` 최신을 빌드해 `/` 를 폰 390×844(첫 화면, 끝까지)와 1440×900(첫 화면, 오른쪽 패널 끝까지)으로 찍어요. 앞 바퀴 PR 의 설명을 읽기 전에 사진부터 봐요.
2. **찾기.** 그 사진을 아래 다섯 가지 눈으로 보고 찾은 것을 다 적어요. 고칠 곳은 `파일:줄`, 까닭은 잰 값(px, 글자 크기, 줄 수, 대비)으로 적어요. 짐작만으로는 적지 않아요.
   - 5초. Instagram 에서 처음 온 사람이 폰 첫 화면에서 무엇인지, 무엇을 할 수 있는지 아는가요? 이 눈이 가장 무거워요.
   - 위계. 제목, 본문, 머리말의 크기와 굵기 차례가 한 규칙인가요?
   - 리듬. 섹션 사이 간격, 선, 여백, 정렬이 한 규칙인가요? px 로 재요.
   - 폰. 첫 844px 에 무엇이 보이나요? 가로 넘침은 없나요(`documentElement.scrollWidth ≤ innerWidth`)? 누르는 칸이 44px 인가요? 줄바꿈이 어색한 곳은 없나요?
   - 브랜드. 매니페스토와 같은 이야기를 하나요? 생태계가 읽히나요?
3. **앞 바퀴와 글.** 앞 바퀴 PR 의 「남은 것」과, 앞 바퀴 PR 에 달린 창작자 글을 찾은 것 목록에 더해요. 창작자 글은 `author_association` 이 `OWNER`, `MEMBER`, `COLLABORATOR` 이고 Claude Code 꼬리말(`Generated by [Claude Code]`, `Generated with [Claude Code]`)이 없는 글이에요. 일꾼은 `patternflow-bot` 계정이라 `MEMBER` 로 보여서 꼬리말로 가려요. 창작자 글이 가장 먼저예요.
4. **다 고치기.** 찾은 것을 다 고쳐요. 섹션마다 따로 고치지 말고 한 규칙(간격 단위, 글자 크기 차례, 선)을 세워 첫 화면 전체에 맞춰요.
5. **다시 보고 또 고치기.** 고친 뒤 다시 찍어 2번부터 다시 해요. 새로 보이는 어긋남(고치다 생긴 것 포함)을 또 고쳐요. 이 고리를 적어도 두 번 돌고, 더 찾을 것이 없을 때 멈춰요.
6. 2번에서 볼 곳은 맨 아래 「볼 곳」에 더 있어요.
7. **`[BLOCKED]` 로 창작자를 기다리지 않아요.** 막히면 할 수 있는 만큼 하고, 막힌 까닭은 「가정」에 적어요.

## 증거

`web/` 에서 돌리고 각 출력의 끝줄을 「증거」에 붙여요.

```sh
npm ci
npm run lint -- --max-warnings=0
npm run typecheck
npx vitest run src/components/sections src/components/layout
npm run build
```

글을 더했으면 `npm run check:voice` 도 돌려요.

화면을 바꾼 바퀴는 고치기 전과 뒤를 390px 와 1440px 로 찍어요. 1440 은 오른쪽 패널(`main.content-panel`)을 끝까지 찍어요. 패널이 안에서 스크롤해서 전체 쪽 찍기로는 안 나와요. 창 높이를 `scrollHeight` 만큼 키우고 패널만 잘라요. 로고 이미지는 `loading="lazy"` 라서, 끝까지 찍기 전에 패널을 끝까지 내려 그림을 받아 둬요. `web/` 에는 Playwright 가 없고 `package.json` 은 고치지 않아요. 스크래치 폴더에 `playwright-core` 를 깔고 컨테이너의 Chromium 을 써요.

```sh
# web/ 에서
npm run build && (npx next start -p 3100 &)
# 스크래치 폴더에서
npm init -y && npm i playwright-core@1.56.1
```

```js
// shot.mjs — node shot.mjs http://localhost:3100/ after
import { chromium } from "playwright-core";
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}-${w}-fold.png` });
  const el = w < 500 ? null : await page.$("main.content-panel");
  const full = el ? await el.evaluate((m) => m.scrollHeight) : await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(async () => {
    const m = document.querySelector("main.content-panel") || document.scrollingElement;
    for (let y = 0; y < m.scrollHeight; y += 600) { m.scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
    m.scrollTo(0, 0);
  });
  if (el) {
    await page.setViewportSize({ width: w, height: full + 20 });
    await page.waitForTimeout(1500);
    const box = await el.boundingBox();
    await page.screenshot({ path: `${out}-${w}-full.png`, clip: { x: box.x, y: 0, width: box.width, height: full } });
  } else {
    await page.screenshot({ path: `${out}-${w}-full.png`, fullPage: true, timeout: 90000 });
  }
  await page.close();
}
await browser.close();
```

사진은 PR 에 이렇게 남겨요. 브랜치에 남기지 않아요.

1. 사진을 `round-shots/<바퀴>-before-390-fold.png` 같은 꼴로 두고 사진만 커밋해서 push 해요. 경로는 영문, 숫자, `._-` 만 써요.
2. 바로 다음 커밋에서 `git rm -r round-shots` 하고 push 해요.
3. 본문의 그림 주소는 1번 커밋의 SHA 로 써요. 꼴은 `https://github.com/Patternflow-lab/Patternflow/blob/<사진 커밋 SHA>/round-shots/<파일>.png?raw=true` 예요.

## PR 본문

첫 줄, 창작자가 폰에서 읽을 한두 문장, 고치기 전과 뒤 사진(폰 390 첫 화면과 끝까지가 먼저, 데스크톱 1440 패널 끝까지가 그 아래), 찾은 것과 고친 것, 증거, 가정 차례예요.

- 「찾은 것과 고친 것」은 표예요. 찾은 것마다 잰 값, 고친 곳, 고친 뒤 잰 값이에요. 고리를 몇 번 돌았는지도 적어요.
- 그 뒤에 절 둘을 둬요.

```md
## 첫 화면 바퀴
바퀴 3 · 전부 고치기 · 고리 3번

## 남은 것
이번에 못 고친 것과 다음 바퀴가 볼 곳. 까닭과 잰 값
```

글은 `docs/voice.md` 대로 써요.

## 볼 곳

바퀴마다 아래를 다 재고, 가장 약한 곳을 가장 크게 고쳐요. 앞 바퀴가 고친 곳도 새로 봐요.

- **폰에서 처음 열 때.** CPU 4배 느리게, 1.6Mbps 로 늦춰서 재요. 첫 그림이 언제 뜨나요? 가장 큰 그림(LCP)은 언제 서나요? 뜨는 동안 자리가 밀리나요(CLS)? 받는 양은 얼마인가요?
- **Instagram 안에서 여는 화면.** 위아래 막대 때문에 첫 화면이 더 짧아요. 390×664 로도 찍어요.
- **여러 폭.** 360, 390, 430, 600, 768, 900, 1024, 1280, 1440, 1920 에서 줄바꿈, 한 낱말만 남는 줄, 가로 넘침, 사진 자르기를 봐요.
- **사진.** 벽의 사진 아홉 장이 같은 크기와 밝기로 읽히나요? 패널이 잘리거나 흐린 사진은 없나요? 폰이 받는 사진이 그려지는 크기보다 크지 않나요?
- **Use cases 띠.** 폰에서 다음 카드가 있다는 것이 보이나요? 넘길 때 걸리거나 튀지 않나요?
- **노브 넷.** 폰에서 손가락으로 돌릴 때 화면이 같이 스크롤되지 않나요? 처음 온 사람이 돌려도 되는 것인 줄 아나요?
- **글자.** 크기 단계가 몇 개인가요? 줄 간격과 글자 폭이 크기마다 맞나요?
- **키보드와 화면 읽기 프로그램.** 초점이 보이나요? 순서가 맞나요? 대비가 4.5:1 을 넘나요?

## 멈출 때

고치기 전과 뒤 사진을 나란히 놓았을 때 창작자가 바로 알아볼 만한 것을 하나도 못 찾으면, 작은 것을 억지로 고치지 않아요. PR 본문 첫 줄 아래에 「첫 화면은 여기서 멈춰도 돼요」 라고 적고, 잰 값만 남기고 `[DONE]` 을 달아요.
