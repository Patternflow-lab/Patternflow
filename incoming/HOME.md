# 첫 화면 바퀴

patternflow.work 첫 화면(`/`)을 다듬는 바퀴예요. 한 바퀴는 PR 하나예요. 포크 `Patternflow-lab/Patternflow` 의 `home` 브랜치로 PR 을 내고, `[DONE]` 을 달면 총괄이 머지해요. 한 번에 한 바퀴만 돌아요. 앞 바퀴가 머지되면 다음 바퀴가 떠요.

총괄이 붙이는 일꾼 규칙이 먼저예요. 이 파일은 거기에 이 바퀴에만 있는 것을 더해요. 둘이 어긋나면 일꾼 규칙을 따르고, 어긋난 곳을 PR 본문 「가정」에 적어요.

`home` 의 첫 커밋은 창작자가 12월 12일에 로컬에서 고친 판이에요(원래 레포 `dev` 114e888 위). 이 파일과 `incoming/` 은 원래 레포로 가지 않아요.

## 무엇을 위해

창작자가 12월 12일에 한 말이에요.

> 이제 좀 웹사이트 첫인상좀 제대로 깔끔하게 수정하고있거든. 막 설명도 조금 정리해서 간단히 올려놨고. 기존에는 정보가 아에 없었거든. 근데 아직 디자인적으로 완성도가 좀 떨어지는거같고, 그래서 패턴플로우가 어떤 브랜드? 인지? 막 생태계 어쩌고 아 어쨋든 뭔가 패턴플로우를 제대로 전달할수있으면 좋겠어.

> 파이허브가 밤새 계속 최소 5에이전트가 계속 보완개선수정 해서 완성도 높은 디자인 뽑아달라는 소리야.

> 근데 다섯개를 동시에 한다고? 그건 너무 과하지 않아? 이건 급하게 할필요 없는데 그냥 한번 하고, 확인하고 개선할거 찾고 또 하고 그렇게 레이아웃 디테일이나 그런거 아주 제대로 맞추게 하는게 낫지 않아? 동시에 하고 합치면 어긋나는곳 분명 있는데

> 아니아니 큐앤에이도 AI가 계속 잘 만들게 하긴 해줘. 나는 방향 준거고. 뭐 어쨋든 중요한건 디자인임. 딱 인스타(거의 거기서 옴)에서 패턴플로우를 보고 처음 들어온 사람이 이게 어떤거고 극런건 엄청 쉽게 확실히 알 수 있도록. 그리고 그래서 모바일 버전이 더 중요하기도 하긴 해. 그런거 인지하게 넣어줭.

### 누가 오나 — 폰이 먼저예요

들어오는 사람은 거의 Instagram 에서 Patternflow 영상을 보고 처음 온 사람이에요. 그래서 폰으로 와요. **폰 390px 가 먼저이고 데스크톱은 그다음이에요.**

- 판단은 늘 폰 390×844 첫 화면에서 시작해요. 그 사람이 스크롤 한두 번 안에 「이게 무엇이고, 나도 할 수 있구나」 를 아주 쉽게, 확실히 알아야 해요.
- 줄을 고를 때, 채울 때, 순위를 매길 때 폰 첫인상에 닿는 일을 위에 둬요.
- PR 의 첫 사진은 폰 390 이에요. 데스크톱 1440 은 그 아래예요.
- 데스크톱이 깨지지 않는 것은 지켜요. 하지만 둘이 부딪히면 폰을 따라요.

처음 온 사람이 첫 화면에서 셋을 알게 해요.

1. 이게 무엇인지. 오픈소스 LED 신디사이저이고, 노브로 빛을 연주해요.
2. 어떤 브랜드인지. 누구나 직접 만들고, 패턴을 만들어 나누고, 세계의 Patternflow 가 그 패턴을 틀어요. 창작자가 말한 「생태계」예요.
3. 다음에 무엇을 할지. 만들기, 브라우저에서 해 보기, 패턴 만들기예요.

그리고 디자인 완성도예요. 위계, 간격의 규칙, 글자 크기 차례, 폰 배치, 마감이에요.

## 창작자가 정한 것

- 히어로에서 「Get One」 과 「Build it — GitHub」 단추, 「Every Patternflow plays every pattern we make.」, 「Around 50 people have made one so far.」, 「Four knobs. The pattern answers as you turn them.」 를 창작자가 뺐어요. 다시 넣지 않아요. Crowd Supply 는 질문 안에서만 이어요.
- 세 덩어리 글(Open-source hardware, Media art, made easy to make, Easy and fun)은 창작자가 쓴 글이에요. 자리와 모양은 바꿔도 되지만 문장은 고치지 않아요. 고칠 곳이 보이면 「가정」에 적어요.
- 디자인의 결은 창작자가 고친 판 그대로예요. 지금 쓰는 크림 바탕, 잉크색, 산세리프 제목, 모노 작은 머리말, 가는 선이에요. 새 색, 새 글꼴, 그림자, 둥근 모서리, 그라디언트, 꾸밈 움직임은 넣지 않아요. 바꾸는 것은 크기, 간격, 차례, 정렬, 덜어내기예요.
- 사진 벽은 다른 사람이 만든 기기만 보여요(`HomeOverview.tsx` 주석). 전시, 판매, 창작자 기기는 넣지 않아요.

## 질문 (창작자가 준 방향)

지금 질문 다섯은 AI 가 임시로 쓴 거예요. 창작자 말로 「별론데」 예요. 아래는 창작자가 적은 질문과 답인데, 창작자 말로 「나는 방향 준거고」 예요. 문장은 바퀴가 쓰고 바퀴마다 더 낫게 다듬어요. 질문을 더하거나 빼거나 차례를 바꿔도 돼요. 지킬 것은 셋이에요. 아래 방향(직접 만들기를 권한다, 초보도 된다, 자료는 다 열려 있다, 도움 받는 길이 여럿이다)을 따르고, 사이트에 있는 사실과 아래 답에 든 사실만 쓰고, 숫자와 주장을 지어내지 않아요. 사이트 글은 영어이고 `docs/voice.md` 대로 써요.

> 가지고 싶어요, 살 수 있나요?
> → 크라우드 펀딩을 했어요. 2만3천달러정도 모금되었고 관심있으시면 보세요. 그치만 직접 만드는걸 추천드려요. 더 빠르고 재밌고 저렴하거든요.
>
> 초보자도 만들 수 있어요?
> → 직접 재료를 구매하고 프린팅하고 납땜해서 하드웨어부터 만들어요. 정말 쉽고 간단한 구성이라 하드웨어 입문용으로 쓰셔도 되어요. 그런분들 여럿 계시고 재밌었다고 해주셨어요.
>
> 어떻게 만들어요? (이건 전꺼랑 순서 어케하지? 몰루)
> → 깃허브에 모든 자료가 정리되어있고 빌드가이드도 있어요. 웹에도 가이드탭에 잘 정리되어있어서 그걸 보고 진행하셔도 되요. 거기서 시뮬레이션을 미리 보셔도 좋구요.
>
> 패턴 어디서 만들어요?
> → 커뮤니티창 안에 패턴랩 있고 막... ㅇ란렁나런ㅇ란어
>
> 만들다 문제 생기면 어떡하죠?
> → 디스코드에 들어오셔서 물어보셔도 되구 깃허브 이슈로, 아님 인스타 디엠으로 주셔도 되요 편한 방식으로...
>
> 이런것들? 전시 워크숍 콜라보 그건 사실 여기에 올릴 내용들은 아니긴 해. 소리 그건 넣으면 좋고 응.

- 「Exhibitions, workshops, or collaborations?」 는 빼요.
- 소리 · MIDI 질문은 남겨요. 지금 답(Editions 의 Audio · Performance, Features 쪽)은 사이트에 있는 사실이라 그대로 써도 돼요.
- 「패턴 어디서 만들어요?」 는 창작자 답이 끊겼어요. 사이트에 있는 사실로 채워요. Pattern Lab(`/pattern-lab`)에서 AI 로 패턴을 만들고, Community 에 올리면 어느 Patternflow 든 그 패턴을 틀어요. 기기 없이 브라우저에서 노브를 돌려 보는 Pattern 탭은 이 답에 합쳐요.
- 「초보자도」 와 「어떻게」 의 차례는 창작자도 정하지 않았어요. 바퀴가 정하고 까닭을 PR 에 적어요.
- 링크는 사이트에 이미 있는 것만 써요. GitHub `https://github.com/engmung/Patternflow` 와 이슈, Discord `https://discord.gg/Vr9QtsxeTk`, Instagram `https://www.instagram.com/patternflow.work/`, `CROWD_SUPPLY_URL`, `/guide`, `/guide/build` 예요.

## 브랜드를 말할 때

브랜드 말은 `docs/manifesto.md` 와 `README.md` 에서 가져와요. 그 두 문서에 있는 사실과 낱말만 써요. 매니페스토는 `check:human-lock` 이 지키는 글이라 고치지 않고 읽기만 해요. 수(만든 사람 수, 나라 수)는 코드의 데이터에서 세서 쓰고, 센 방법을 PR 에 적어요. `web/src/components/sections/InsideGlobe/builds.ts` 같은 곳이에요.

## 범위

하는 곳은 `/` 의 첫 칸이에요.

- `web/src/components/sections/Hero.tsx`, `HomeOverview.tsx`, `HomeOverview.module.css`, `HomeOverview.test.tsx`
- `web/src/components/sections/RightPanel.tsx` 의 hero 칸
- `web/src/components/layout/Footer.tsx` 와 `web/src/app/globals.css` 의 hero 와 footer 규칙
- `web/src/components/sections/` 아래의 새 컴포넌트와 모듈 CSS
- `web/public/press/`
- 데스크톱 왼쪽 지구본 위 안내 글(`InsideGlobe/GlobeViewer.tsx:102`)

안 하는 것이에요.

- 다른 쪽의 내용. 가이드, 저널, 커뮤니티, Pattern Lab, Build · Pattern · Inside 탭 안의 글과 화면이에요.
- `firmware/`, `shared/`, `hardware/`, `tools/`, `integrations/`, `web/drizzle/`
- `package.json` 과 잠금 파일, 의존성을 더하거나 올리는 일
- 3D 무대와 지구본의 그리기 코드(`components/3d/`, `InsideGlobe/` 의 안내 글 밖)
- `check:human-lock` 이 지키는 글(README 의 세 절, 저널, 릴리스 노트, 매니페스토)
- `AGENTS.md`, `CLAUDE.md`, `.github/`, `.claude/`, `CHANGELOG.md`
- `incoming/HOME.md` 는 「후보 채우기」 바퀴만 고쳐요.

## 한 바퀴의 꼴

급하지 않아요. 한 바퀴가 한 가지를 끝까지 맞추고, 다음 바퀴가 그것을 확인하고 이어 가요. 레이아웃 디테일을 px 단위로 제대로 맞추는 것이 목표예요.

1. **보기.** `home` 최신을 빌드해 `/` 를 폰 390×844(첫 화면, 끝까지)와 1440×900(첫 화면, 오른쪽 패널 끝까지)으로 찍어요.
2. **앞 바퀴 확인.** 바로 앞에 머지된 바퀴 PR 이 바꾼 곳을 그 사진에서 다시 재요. 정렬, 간격, 줄바꿈, 가로 넘침, 폰과 데스크톱의 차이, 다른 섹션과 어긋난 곳을 봐요. 어긋난 곳이 있으면 그것을 고치는 것이 이번 바퀴 일이에요. 아래 「고르는 차례」보다 먼저예요.
3. **고르기.** 어긋난 곳이 없으면 아래 「고르는 차례」대로 한 줄을 골라요.
4. **고치기.** 고친 뒤 다시 찍어서 고친 곳과 그 둘레를 px 로 재요. 한 바퀴엔 한 가지만 해요. 크면 앞 조각만 하고 남은 조각은 「다음 바퀴」에 적어요.

## 고르는 차례

1. 바퀴 PR 은 base 가 `home` 이고 본문에 `## 첫 화면 바퀴` 절이 있는 포크 PR 이에요. 열린 것, 머지된 것, 머지되지 않고 닫힌 것을 다 봐요. 바퀴 번호는 hub 가 작업 글에 적어 줘요.
2. 앞 바퀴 PR 에 일을 시키는 글이 있으면 그 일이 먼저예요. 따르는 글은 `author_association` 이 `OWNER`, `MEMBER`, `COLLABORATOR` 이고 Claude Code 꼬리말(`Generated by [Claude Code]`, `Generated with [Claude Code]`)이 없는 글뿐이에요. 일꾼은 `patternflow-bot` 계정이라 `MEMBER` 로 보여서 꼬리말로 가려요. 이미 맡은 글은 건너뛰어요.
3. 글이 없으면 아래 「후보」 표에서 남은 줄 가운데 순위 숫자가 가장 작은 줄이에요. 끝난 줄은 열렸거나 머지됐거나 닫힌 바퀴 PR 의 `## 첫 화면 바퀴` 절에 적힌 줄이에요. 번호가 아니라 「무엇」 글로 가려요.
4. 남은 줄이 셋보다 적으면 그 바퀴는 줄을 고르지 않고 「후보 채우기」를 해요.
5. **`[BLOCKED]` 로 창작자를 기다리지 않아요.** 창작자는 자고 있어요. 막히면 할 수 있는 만큼 하고, 막힌 까닭은 「가정」에 적어요.

## 후보 채우기

1. 앞 바퀴 PR 들의 설명을 읽기 전에 `home` 최신을 빌드해요. `/` 를 390×844 와 1440×900 으로 찍어요. 첫 화면 한 장, 오른쪽 패널 끝까지 한 장이에요. 그 사진을 다섯 가지 눈으로 봐요.
   - 5초. Instagram 에서 처음 온 사람이 폰 첫 화면에서 무엇인지, 무엇을 할 수 있는지 아는가요? 이 눈이 가장 무거워요.
   - 위계. 제목, 본문, 머리말의 크기와 굵기 차례가 한 규칙인가요?
   - 리듬. 섹션 사이 간격과 선이 한 규칙인가요? px 로 재요.
   - 폰. 첫 844px 에 무엇이 보이나요? 가로 넘침은 없나요(`documentElement.scrollWidth ≤ innerWidth`)? 누르는 칸이 44px 인가요?
   - 브랜드. 매니페스토와 같은 이야기를 하나요?
2. 표를 10~15 줄로 채워요. 폰 첫인상에 닿는 줄을 위에 둬요. 끝난 줄은 빼고, 남은 줄은 `home` 에서 아직 맞는지 다시 봐요. 한 줄은 PR 하나 크기예요. 고칠 곳은 `파일:줄`, 까닭은 잰 값으로 적어요. 짐작만으로는 줄을 만들지 않아요.
3. 「후보」 머리 줄을 그날 날짜와 `home` SHA 로 고쳐요.
4. 이 파일의 「후보」 절만 고쳐요. 화면은 바꾸지 않아요. `## 첫 화면 바퀴` 절은 `바퀴 N · 후보 채우기` 예요.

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

첫 줄, 창작자가 폰에서 읽을 한두 문장, `앞 바퀴 확인:` 한 줄(무엇을 재 봤고 어긋남이 있었는지), 고치기 전과 뒤 사진(폰 390 첫 화면과 끝까지가 먼저, 데스크톱 1440 패널 끝까지가 그 아래), 한 일, 증거, 가정 차례예요. 그 뒤에 절 둘을 둬요.

```md
## 첫 화면 바퀴
바퀴 3 · 후보 3 「질문을 창작자가 준 방향으로 다시 써요」

## 다음 바퀴
남은 줄 셋과 한 줄 까닭
```

글은 `docs/voice.md` 대로 써요.

## 후보

12월 12일 `home` 첫 커밋을 재서 적었어요. 폰 첫인상에 닿는 줄을 위에 뒀어요. 데스크톱은 1440×900 에서 오른쪽 패널이 689px 이에요. 폰은 390×844 예요.

| 순위 | 무엇 | 까닭 | 고칠 곳 | 확인 |
|---|---|---|---|---|
| 1 | 폰 첫 화면 844px 이 무엇인지 말해요 | Instagram 에서 온 사람이 처음 보는 화면이에요. 390 첫 화면엔 로고, 두 줄 소개, 영상, 첫 덩어리 제목까지 보여요. 영상이 342×192 로 화면의 큰 몫을 써요. 처음 온 사람이 첫 화면에서 「무엇 · 무엇을 할 수 있는지」 를 아는지 재요. 히어로에 사기 단추는 넣지 않아요. | `web/src/components/sections/Hero.tsx:173`~`:235`, `globals.css` 의 hero 규칙 | 390 첫 화면 사진 고치기 전과 뒤 |
| 2 | 낡은 시험을 지금 화면에 맞춰요 | `HomeOverview.test.tsx` 가 예전 초안을 봐요. h2 「Patternflow is an LED synthesizer for playing light.」, h3 셋, 링크 0개를 찾아서 `npx vitest run src/components/sections/HomeOverview.test.tsx` 가 빨개요(1 failed). | `web/src/components/sections/HomeOverview.test.tsx` | 그 시험이 초록 |
| 3 | 질문을 창작자가 준 방향으로 다시 써요 | 지금 다섯은 AI 가 임시로 쓴 거예요. 방향은 위 「질문」 절에 있어요. 문장은 바퀴가 쓰고, 뒤 바퀴들이 계속 다듬어요. 「Exhibitions…」 는 빼고, 소리 질문은 남기고, 「Can I try it without building…」 은 패턴 답에 합쳐요. | `web/src/components/sections/HomeOverview.tsx:253`~`:368` | 질문 목록과 링크를 보는 시험, `check:voice`, 390 · 1440 사진 |
| 4 | 생태계를 한눈에 보여요 | 창작자가 바란 「어떤 브랜드인지 · 생태계」 가 화면에 따로 없어요. 만들기 → 연주 → 패턴 만들기 → 나누기 → 세계의 Patternflow 가 그 패턴을 틀기, 이 고리를 매니페스토의 말로 짧게 보여요. 세 덩어리 글의 문장은 그대로 둬요. | `web/src/components/sections/` 새 컴포넌트, `HomeOverview.tsx` 의 자리 | 390 · 1440 사진, 쓴 말이 매니페스토 어디에 있는지 PR 에 |
| 5 | 섹션 사이 간격과 머리말이 한 규칙이에요 | 세 덩어리 글, 사진 벽, 빌더 말, 질문, 언론, 푸터의 위아래 여백과 선을 px 로 재서 한 규칙으로 맞춰요. 머리말(FROM PEOPLE WHO BUILT ONE, QUESTIONS, IN THE PRESS) 은 있는데 사진 벽엔 없어요. | `web/src/components/sections/HomeOverview.module.css` | 고치기 전과 뒤의 여백 표, 390 · 1440 사진 |
| 6 | 히어로 로고 마크와 글자가 한 덩어리로 맞아요 | 새 마크(`Hero.tsx:176`~`:187`)와 「Patternflow」 글자의 높이, 사이 간격, 아랫줄을 1440 과 390 에서 재요. 어긋나면 맞춰요. | `web/src/components/sections/Hero.tsx:176`~`:187`, `globals.css` 의 `.hero-mark` | 두 폭에서 잰 값, 사진 |
| 7 | 사진 벽 밑 안내 글이 폰에서 틀리지 않아요 | 「explore the globe on the left」 인데 폰엔 왼쪽 지구본이 없어요. | `web/src/components/sections/HomeOverview.tsx:217` | 390 · 1440 사진 |
| 8 | 사진 벽이 열리자마자 다른 사진으로 바뀌지 않아요 | 서버는 `orderedBuilds` 앞 12장을 그리고, 하이드레이션 뒤 `useEffect` 가 무작위 12장으로 바꿔요(`:183`~`:185`). 첫 화면에서 사진이 한 번 갈려요. | `web/src/components/sections/HomeOverview.tsx:58`~`:82`, `:183`~`:185` | 렌더 시험, 로드 뒤 3초 동안 사진 주소가 그대로인지 |
| 9 | 빌더 말 셋이 읽기 좋은 길이와 모양이에요 | SimonePDA 말이 1440 에서 일곱 줄이고 다른 둘보다 두 배 길어요. 셋의 글자 크기와 줄 길이를 재서 한 모양으로 맞춰요. 말의 낱말은 고치지 않아요(남의 말이에요). | `web/src/components/sections/HomeOverview.tsx:84`~`:103`, `HomeOverview.module.css:110`~`:145` | 390 · 1440 사진 |
| 10 | 질문 목록과 언론 섹션 사이에 선이 두 줄로 서지 않아요 | 마지막 질문의 아랫선(`.faqItem` `border-bottom`)과 `.press` 윗선이 1440 에서 65px 간격으로 겹쳐 보여요. 폰도 같아요. | `web/src/components/sections/HomeOverview.module.css:144`~`:150`, `:234`~`:237` | 390 · 1440 사진 |
| 11 | 언론 로고가 한 줄의 무게로 읽혀요 | 네 칸 그리드에 로고가 칸 왼쪽에 붙어(`object-position: left center` `:269`) 오른쪽 칸이 633px 대신 547px 에서 끝나요. 네모 로고(41px)와 가로 로고(128~156px)의 무게가 들쭉날쭉하고, DigiKey 빨강이 혼자 튀어요. | `web/src/components/sections/HomeOverview.module.css:240`~`:285`, `HomeOverview.tsx:105`~`:155`, `:371`~`:395` | 390 · 1440 사진, 각 로고의 그려진 폭과 높이 표 |
| 12 | 데스크톱 푸터의 가운뎃점이 줄 끝에 혼자 남지 않아요 | 689px 패널에서 「Firmware & web code — MIT ·」 다음이 줄을 넘어가서 `·` 가 줄 끝에 매달려요. 640px 아래에선 점을 숨겨서 괜찮아요. | `web/src/components/layout/Footer.tsx:5`~`:10`, `web/src/app/globals.css:798`~`:809` | 1440 사진, 점이 줄 끝에 없음 |
| 13 | 데스크톱 지구본이 무엇인지 말해요 | 1440 첫 화면의 왼쪽 절반이 지구본인데 위 글은 「Click a marker to explore」 뿐이에요. 표시가 세계의 빌더가 만든 기기라는 말이 없어요. `builds.ts` 에 `category: 'builds'` 줄이 24개예요. 그 가운데 창작자 기기와 사진 없는 줄은 사진 벽이 빼요. | `web/src/components/sections/InsideGlobe/GlobeViewer.tsx:102` | 1440 사진, 수를 센 방법 |
