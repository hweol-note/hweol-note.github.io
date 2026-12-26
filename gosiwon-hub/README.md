# 🍑 서울 고시원 올인원 허브 (PWA) v2.1 — 25개구 중립 공용 웹앱

서울 25개구 **고시원 5,180곳 공공데이터** 검색 + **고시원넷 매물 9,357건**(🔍 상세 정보 포함 136 + 📋 전체 매물 목록 9,221) 분석 + **보수적 순수익 계산기** + 추천 부동산 + **현장 임장 기록장**을 한 화면에 담은 GitHub Pages용 정적 PWA입니다.

- 제작자 표기: **덜빨간사춘기 🍑** (실명·개인정보 없음)
- 배포 주소: https://hweol-note.github.io/gosiwon-hub/
- 배포 위치: `hweol-note/hweol-note.github.io` 저장소의 `gosiwon-hub/` 폴더 (public, GitHub Pages `main` 루트)

> **v2.1 원칙 — 카페 공용 · 완전 중립**: 누구나 쓰는 공용 앱입니다. 특정 자치구나 특정 매물을 편애하는 그룹·추천순위·강조 표기 없이, 서울 25개구를 모두 같은 기준으로 담았습니다. 자치구 칩·그래프는 25개구 가나다순이며, 상세 매물(상세 페이지 실조회분)은 중립 배지 `🔍 상세 정보 포함`으로만 구분합니다.

---

## 1. 폴더 구성

| 파일 | 크기 | 설명 |
|---|---:|---|
| `index.html` | 약 135 KB | 4탭 전체 UI·로직(단일 파일, 인라인 CSS/JS) |
| `manifest.json` | 0.8 KB | PWA 매니페스트 (`id/start_url/scope: "./"`, standalone) |
| `sw.js` | 1.6 KB | Service Worker (네트워크 우선 + 캐시 폴백, 캐시명 `gosiwon-hub-v2.1`) |
| `icon-192.png` / `icon-512.png` | 14.6 / 61.9 KB | 복숭아 🍑 파스텔 아이콘 |
| `data/seoul_gosiwons.json` | 1,150,862 B | 공공데이터 5,180행 경량 배열 |
| `data/seoul_stats.json` | 약 11 KB | 자치구·동·층·연식·소방서 통계 (자치구 가나다순, 강조 그룹 없음) |
| `data/listings.json` | 약 1.4 MB | **고시원넷 매물 9,357건** — `deep` 136건 + `list` 9,221건(열 배열) |
| `data/agencies.json` | 대기 | 추천 부동산 데이터 (비어 있음 · 병합 대기) |
| `data/checklist.json` | 대기 | 체크리스트 8분야 틀(항목 비어 있음 · 교재 반영 대기) |
| `data/raw/` | 1.5 MB | 원본 xlsx/csv — **배포 제외** (앱이 참조하지 않음) |
| `scripts/build_data.py` | — | 공공데이터 원본 → JSON 정제 스크립트 |
| `scripts/build_listings.py` | — | 상세 38건 + 25개구 목록 전수 JSON → `data/listings.json` 병합 스크립트 |
| `scripts/detail_25_45_ingest.py` / `merge_detail_25_45.py` | — | 2.5~4.5억 상세 배치1(용산·성북·성동 98건) 추출 정규화(jsonl 증분) / `deep` 병합 스크립트 |
| `scripts/verify_hub.py` | — | Playwright 자동 검증 + `verify_*.png` 스크린샷 |
| `screenshots/` | — | 1단계 검증 스크린샷 + `verify_results.txt` |
| `verify_*.png` | — | v2.1 대표 스크린샷(데스크톱·모바일) |
| `README.md` | — | 이 문서 |

로컬 실행: `cd work/gosiwon-hub && python3 -m http.server 8765` → `http://127.0.0.1:8765/`

---

## 2. 공공데이터 (변경 없음)

### 출처
- **서울특별시 고시원 정보** — 공공데이터포털 `data.go.kr/data/15030030/fileData.do` (데이터셋 `서울특별시 고시원 정보_20251231`, 공공저작물 출처표시 제1유형)
- **서울 열린데이터광장 OA-22217** — `2026년도 고시원 현황.xlsx` (621,191 B) 주 사용 / `서울특별시 고시원 정보_20251231.csv` (946,187 B) 교차검증. 두 파일 5,180행 전부 일치.

### 핵심 통계 (기준일 2025-12-31)
| 항목 | 값 |
|---|---:|
| 전체 | **5,180곳** (정상 5,158 · 휴업 22) |
| 평균 영업장 면적 | **394.43㎡ (119.3평)** · 중앙값 348.36㎡ |
| 지상 전용 | **4,436곳 (85.6%)** · 지하 포함 728곳 (14.1%) |
| 평균 연식 | **13.3년** (설치신고 1992~2025) |

---

## 3. 고시원넷 매물 데이터 (v2.1 · 서울 25개구 전수)

### 3-1. 구성 — `data/listings.json`

```json
{
  "meta": {
    "status": "ready", "updatedAt": "2026-12-27",
    "total": 9357, "detailCount": 136, "deepCount": 136, "listCount": 9221,
    "districts": ["강남구", "강동구", "…25개구 가나다순…", "중랑구"],
    "detailNotice": "서울 25개구 2.5~4.5억 상세 데이터는 순차 업데이트 중",
    "listCols": ["id","gu","title","areaM2","rooms","total","totalRaw","regDate","hint"],
    "notes": ["…표기 원칙…"]
  },
  "deep": [ { "id": "…", "tier": "deep", "detail": true, "gu": "…", … } ],
  "list": { "cols": ["id","gu","title","areaM2","rooms","total","totalRaw","regDate","hint"],
            "rows": [ ["646390","은평구","★★은평 역세권 급매 인하!…",495.0,32,45000,"45000","2026-12-26",null], … ] }
}
```

| 구분 | 건수 | 출처 | 있는 값 | 없는 값(null) |
|---|---:|---|---|---|
| 🔍 **상세 정보 포함** (`deep`, `detail:true`) | **136** | 고시원넷 **상세 페이지 실조회** (2026-12-26 38건 + 2026-12-27 배치1 98건: 용산 16·성북 31·성동 51) | 보증금·월세·관리비·권리금(총액−보증금)·환산보증금(보증금+월세×100)·방/욕실·기재 순수익(원문)·중개사(상호·전화)·원문 링크. 2026-12-26분 38건은 역·도보·배후수요·보수적 순수익까지 포함 | 배치1 98건의 역·도보·배후수요·보수적 순수익·회수 개월·연수익률 → **미조회(null)** |
| 📋 **전체 매물 목록** (`list`, 목록 전용) | **9,221** | 서울 **25개구 전체** 목록 페이지 전수(35건/페이지, 2026-12-26 23:28 ~ 12-27 01:06 수집) | 매물번호·구·제목(원문)·면적(㎡)·룸수·**매물가총액(목록 원문)**·원문 표기·작성일·제목 내 동/역 힌트 | `deposit`·`monthlyRent`·`premium`·`convertedDeposit`·`reportedNet`·`conservativeNet`·`agent`·`contact`·`dong` → **미조회** |
| 공공데이터(`seoul_gosiwons.json`) | **5,180** | 서울시 고시원 정보(기준일 2025-12-31) | 상호·상태·구·동·주소·면적·층·소방서·신고일 | 가격 정보 없음 |

- **서울 25개구 전수 목록 완료**: 나머지 18개구 6,077건 + 7개구 3,280건(성북 87 · 동대문 503 · 노원 232 · 성동 469 · 강남 1,063 · 서초 509 · 송파 417) = 9,357건. 상세 레코드 136건과 같은 매물번호는 목록에서 제외해 중복 표시가 없습니다(목록 9,221건).
- **원자료**: `gosiwon/seoul_other18_listings.json`(6,077) · `gosiwon/seoul_7gu_listings.json`(3,280) — 두 파일은 같은 스키마입니다.
- 참고: 목록 전용 매물은 원문 목록에 표시된 값만 담았고, 가격 파싱 불가 84건은 `total=null`(`totalRaw`에 원문 보존) → `미기재` 구간으로 표시합니다.

### 3-2. 상세 레코드 필드 (`deep[]`)

| 필드 | 설명 |
|---|---|
| `id` / `tier` / `detail` | 매물번호(6자리) / `deep` / `true` (상세 조회 완료 플래그) |
| `name` / `titleRaw` / `summary` | 표시 제목 / 고시원넷 원문 제목(확인된 매물만) / 원문 요약 |
| `gu` / `dong` / `origGu` | 자치구·동 / 원문 구 표기(예: 643264 원문 강북구 → 성북구로 정정) |
| `station` / `lines` / `walkMin` / `stationZone` / `walkNote` | 인근 역·호선·동 중심 도보(분)·`초역세권`(≤5)/`역세권`(≤10)/`도보권`(≤15)/`비역세권`/`미확인`·원문 표기 메모 |
| `deposit` / `premium` / `total` / `monthlyRent` / `convertedDeposit` | 보증금 / 권리금(총액−보증금) / 총액(보증금+권리금) / 월세 / **환산보증금=보증금+월세×100** (단위 만원) |
| `managementFee` / `mgmtSeparate` / `mgmtNote` | 관리비(만원)·별도 여부·표기 메모 |
| `rooms` / `baths` / `bathType` / `bath` | 룸 / 욕실 / `전실 개별`·`준개별`·`공용`·`욕실 미기재` / 표기(`전실 개별 (31/31)`) |
| `minFee` / `minFeeBasis` / `conservativeRevenue` / `costText` | 보수적 재계산에 쓴 최저 입실료(만원)·근거(`원문`/`가정`)·보수 월매출·차감 내역 |
| `reportedNet` / `conservativeNet` / `payback` / `annualYield` | 매물 측 기재 월순수익(**미검증**) / 보수적 월순수익 / 권리금 회수 개월(없으면 null=회수 불가·계산불가) / 연환산 수익률(%) |
| `demand` | `{school, hospital, work, axes, schoolText, hospitalText, workText, summary}` 배후수요 3축 |
| `useDate` / `areaM2` / `floor` / `facing` / `btype` | 사용승인일·면적·층·향·건축물 용도(확인된 매물만) |
| `pros` / `cons` / `memo` / `badges` / `regDate` | 장점·약점·메모·배지·등록일 |
| `agent` / `url` / `mobileUrl` | 중개사 `{name(상호), phone}` · 고시원넷 PC/모바일 원문 링크 |

> `2.5~4.5억` 상세 수집이 이어지면, 같은 스키마의 레코드를 `deep` 배열에 추가(각 레코드 `tier:"deep"`, `detail:true`)하면 `2.5~4.5억 상세` 탭과 `🔍 상세 정보 포함` 건수가 자동으로 갱신됩니다.

### 3-4. 2.5~4.5억 상세 배치 1 — 용산구·성북구·성동구 (2026-12-27)

- 범위: 입력 목록(`seoul_other18_listings.json`·`seoul_7gu_listings.json`)에서 `25000 ≤ total_price ≤ 45000`이며 아직 상세 미조회인 매물 → **용산구 16 · 성북구 31 · 성동구 51 = 98건** (기존 deep 38건 중 해당 구 8건은 스킵)
- 조회: 고시원넷 모바일 상세 페이지(`me.gosi1.net/m_searchview_com.php3?number={id}`)를 브라우저로 **순차** 조회 (2026-12-27 01:26~01:57 KST)
- 추출 필드: `id`, `gu`, `dong`, `title`, `total_price`, `deposit`, `key_money`(= total−deposit), `monthly_rent`, `mgmt_fee`, `conversion_deposit`(= deposit+monthly_rent×100), `over_900m`(> 90000), `area_m2`, `rooms`, `bathrooms`, `bath_type`, `listed_sales`, `listed_profit`, `agency`, `contact`, `reg_date`, `desc_snippet`, `url`, `mobile_url`, `detail_fetched_at`
- 미기재는 모두 `null`: 관리비 `00`(관리비 미기재), 면적/룸/욕실 `0`, 원문 룸 수 표기 오류 2건(629218 `5000`, 634351 `36+2`)은 `rooms=null` + `dataIssue`에 원문 보존
- 배치1은 상세 페이지에만 있는 값(보증금·월세·관리비·권리금·환산보증금·룸/욕실·사용승인일·층·향·건축물 용도·주차·기재 순수익 원문·중개사·등록일·상세 설명)만 담고, 역·도보(`stationZone="미확인"`)·배후수요(`demand` 공란)·보수적 재계산(`conservativeNet=null`)·권리금 회수(`payback=null`)·연수익률(`annualYield=null`)은 **미조회(null)** 로 두었습니다. 추정값으로 채우지 않았습니다.
- 기재 순수익(`listed_profit`)은 페이지 원문 문구에서만 추출(범위 `~` 는 하한값 + `*_raw` 보존). '예상/기대' 표기 건은 `listed_profit_note`에 표시.
- 배치1에서 `over_900m=true`(환산보증금 9억 초과)는 0건 (최대 환산보증금 8억, 591262).
- 원자료: `gosiwon/detail_25_45_results.jsonl`(98줄) · `gosiwon/detail_25_45_raw/raw_items.jsonl`(페이지 추출 원문) · 입력 큐 `gosiwon/detail_25_45_queue.json` · 진행 현황 `gosiwon/detail_25_45_progress.md`

### 3-3. 데이터 정합성 원칙 (UI에 반영)
1. **거짓·추정 금지**: 목록 전용 매물은 `deposit`·`monthlyRent`·`premium`·`convertedDeposit`·`reportedNet`·`conservativeNet`·`agent`가 **null(미조회)** — 카드에 `환산보증금 미조회 (목록 전용)`·`보증금·월세·권리금·환산보증금·수익·중개사 미조회`로 명확히 표시. 0으로 채우지 않음.
2. **`total_price` 9억 초과 ≠ 환산보증금 9억 초과**: 목록 전용의 `total`(매물가총액)은 **매물가총액 구간 칩에만** 사용하고, `환산보증금 9억 이하/초과` 배지·`9억 이하만` 필터는 **상세 매물(보증금+월세×100)에만** 적용.
3. **중립 배지**: `🔍 상세 정보 포함`(보라) vs `📋 목록 요약`(점선 회색)·`매물가총액 ○~○억`(민트). 순위·그룹·특정 매물 강조 배지 없음.
4. **매물가총액(raw)** 원문 표기(`3억2천` 등)를 함께 보존·표시.
5. 목록 84건은 가격 파싱 불가(`total=null`) → `미기재` 구간 + `가격 미기재` 배지.

---

## 4. 화면 구성 (v2.1)

### 탭 1 — 🗺️ 서울 전체 고시원 (공공데이터 5,180곳)
- 자치구별 막대·칩 = **25개구 가나다순**(같은 색·같은 기준). 클릭하면 **공유 자치구 선택**(매물 탭과 연동)되어 여러 구를 동시에 선택할 수 있습니다.
- 상단 `🏷️ 고시원넷 매물` 바: (선택 지역) 매물 합계·상세·목록·2억~4.2억·가격 미기재 건수 + `매물 탭에서 보기 →`
- `선택 지역 요약` 표에 **`고시원넷 매물`** 열(총계·상세 수, 선택 구는 가나다순) 추가

### 탭 2 — 🏷️ 고시원 매물 (서울 25개구 · 9,357건)
상단에 **두 개의 서브탭**이 있고, **자치구 멀티 선택은 두 서브탭이 공유**합니다.

1. **📋 전체 매물 목록** — 25개구 전수 목록 요약(모든 가격대) 검색·필터 탭
   - 데이터 구분 칩: `전체 9,357` / `🔍 상세 정보 포함 136` / `📋 목록 요약 9,221`
   - 검색: 제목·구·동·역·매물번호(예: `회기`, `634805`, `관악구`)
   - 정렬: 최신 등록순(기본)·매물가총액 낮은순/높은순·방수 많은순·면적 큰 순
   - **매물가총액 구간 칩(멀티 선택)**: `전체` `2억 미만` `2~3억` `3~3.5억` `3.5~4.2억` `4.2~5억` `5~6억` `6억 이상` `미기재` — 상세=보증금+권리금, 목록=매물가총액(원문)
   - 페이지네이션 24건/페이지(전체 390페이지), 조건 요약 카드(구별 표는 가나다순)
2. **🔍 2.5~4.5억 상세** — 상세 페이지가 조회된 매물 전용 탭
   - 상단 안내: `서울 25개구 2.5~4.5억 상세 데이터는 순차 업데이트 중 · 현재 상세 조회 완료 136건`
   - 필터: 역세권 4구분(초역세권/역세권/도보권/비역세권), 수요 축(🏫 학교/🏥 병원/🏢 직장), `환산보증금 9억 이하만`, 검색
   - 정렬: 총액 낮은순(기본)·높은순·환산보증금 낮은순·권리금 낮은순·보수적 순수익 높은순·방수 많은순·면적 큰 순·최신 등록순
   - 카드: 총액(보증금+권리금)·보증금·권리금·월세·관리비·환산보증금 9억 이하/초과 배지·기재 순수익(미검증) vs 보수적 월순수익·권리금 회수 개월·연수익률·사용승인·면적·층·향·최저 입실료·배후수요 3축·장단점·**상세 설명**·원문 링크·중개사 전화·`🧮 계산기로 불러오기`

### 보수적 순수익 계산기 (매물 탭 하단)
`Σ(방수×최저 입실료) − 월세 − 부가세 10%(별도 시) − 관리비(별도 시) − (전체 방수×방당 공과금, 기본 5만원)` → 월순수익, 권리금 회수 개월(24.36/36개월 기준 배지·게이지), 36개월 벤치마크 권리금, 연환산 수익률, 공실 10% 참고치

### 탭 3 — 🏢 추천 부동산 (대기) · 탭 4 — 📝 현장 임장 기록장
- 체크리스트 8분야 틀(교재 반영 대기), 입실자 모드 임장 기록장(localStorage `gosiwon-hub.imjang.records.v1` / `.draft.v1`), JSON 내려받기·전체 복사
- PWA 설치 배너·오프라인 캐시, 다크모드, 키보드 탭 전환, 모바일 390px 대응(서브탭 2단)

---

## 5. 검증 결과 (v2.1 · 2026-12-27)

`python3 work/gosiwon-hub/scripts/verify_hub.py` → ****73/73 PASS**** (헤드리스 Chromium, 데스크톱 1440×900 · 모바일 390×844, 콘솔 에러 0 · 페이지 에러 0 · 실패 요청 0)

- 정적 검사: 배포 파일(index.html·manifest·sw·README·data/*.json)에 편향 표기·실명 0건, `meta.districts` 25개구 가나다순, `detailCount=136`·`listCount=9,221`·`total=9,357`, `deep` 136건 `detail:true`
- TAB1: 공공데이터 5,180곳·자치구 칩 25개 가나다순·차트 25개 가나다순·상단 칩 `전체 25개구`만·범례 중립·고시원넷 매물 9,357건 바
- 자치구 멀티 선택(성북+동대문+강남): 공공데이터 920곳 / 매물 연동, 선택 해제 시 함께 초기화
- 서브탭: `전체 매물 목록`(기본) ↔ `2.5~4.5억 상세` 전환, 상세 탭 안내 문구·현재 136건, 상세 카드 전용 렌더링
- 매물가총액 구간 8종 건수: 2억 미만 522 · 2~3억 1,365 · 3~3.5억 1,124 · 3.5~4.2억 1,918 · 4.2~5억 1,734 · 5~6억 1,650 · 6억 이상 960 · 미기재 84 (합 9,357)
- 상세 필터(초역세권·9억 이하·병원 축)·정렬(총액 낮은/높은순)·검색·계산기 불러오기·페이지네이션(1/390 ~ 390페이지)
- 모바일: 가로 넘침 없음, 서브탭 2단 노출, 상세 탭 136건

스크린샷: `verify_01_desktop_tab1.png` · `verify_02_desktop_tab1_multiselect.png` · `verify_03_desktop_listings_multi_gu.png` · `verify_04_desktop_listings_list_only.png` · `verify_05_desktop_listings_bucket_3.5_4.2.png` · `verify_06_desktop_detail_tab.png` · `verify_08_mobile_listings_top.png` · `verify_09_mobile_listings_cards.png` · `verify_10_mobile_detail_tab.png` · `verify_11_mobile_detail_cards.png`

1단계(공공데이터 단독) 검증 기록은 `screenshots/test_results.txt`에 남아 있음(119개 항목 PASS).

---

## 6. 개인정보·실명 점검

- 배포 파일(index.html·manifest.json·sw.js·README.md·data/listings.json·seoul_stats.json·agencies.json·checklist.json)에 **사용자 실명·가족·학교·연락처·계정 정보 0건**. 작성자 표기는 `덜빨간사춘기 🍑`만 사용.
- `data/seoul_gosiwons.json`(서울시 공공데이터 원문)에는 일반 고시원 상호와 법정동 지명이 원본 그대로 들어 있으며, 사용자 정보와는 무관합니다.
- 중개사 정보는 고시원넷 매물 원문에 공개된 **사무소 상호·대표 전화번호만** 수록(개인 휴대번호·담당자 실명 미수록).

---

## 7. 배포

- 저장소: `https://github.com/hweol-note/hweol-note.github.io` 안의 `gosiwon-hub/` 폴더 (public)
- GitHub Pages: `main` 브랜치 루트 → `https://hweol-note.github.io/gosiwon-hub/`
- 배포 산출물: `index.html`, `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`, `data/listings.json`, `data/seoul_gosiwons.json`, `data/seoul_stats.json`, `data/agencies.json`, `data/checklist.json`, `README.md` (`data/raw/`·`scripts/`·`screenshots/`·`verify_*.png`는 저장소에 포함하지 않음)
- 캐시 갱신: `sw.js`의 `CACHE_NAME`을 `gosiwon-hub-v2.1`로 올림 (네트워크 우선이라 보통 자동 반영)
- 배포 확인(2026-12-27, v2.1 최초): `https://hweol-note.github.io/gosiwon-hub/` HTTP 200 — `index.html` 144,414 B(9,357건 표시)·`manifest.json` version 2.1·`sw.js` 캐시명 `gosiwon-hub-v2.1`·`data/listings.json` 1,220,806 B. 헤드리스 Chromium으로 라이브 접속해 전체 매물 9,357건·상세 탭 38건·안내 문구 확인(콘솔 에러 0) — 스크린샷 `verify_12_live_deployed.png`. 커밋 `a30db3e`.
- 배포 확인(2026-12-27, 상세 배치1 병합): `data/listings.json` 1,402,525 B(상세 136 · 목록 9,221 · 전체 9,357). 헤드리스 Chromium으로 라이브 접속해 상태 `9,357개 매물 · 상세 136 · 목록 9,221`·상세 탭 안내 `현재 상세 조회 완료 136건`·상세 카드 24장·검색 `642729` 1건·콘솔 에러 0 확인 — 스크린샷 `verify_12_live_deployed.png`. 커밋 `0c591fa`.
