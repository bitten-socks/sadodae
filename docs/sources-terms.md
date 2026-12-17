# 수집 대상 사이트 약관·robots.txt 확인 결과

> 기준 문서 spec-v1 §6-3, §8-⑤. 1단계(`feat/1-collectors`)에서 확인했다.
> 확인일: 2026-12-17 ~ 2026-12-18. 약관은 바뀔 수 있으니 **분기마다 다시 확인**하고 이 문서와 `data/sources.json`의 `termsNote`·`termsCheckedAt`을 같이 고친다.
> 법률 자문이 아니다. 서비스가 커지면 제휴로 바꾼다(spec §6-3).

## 결정 요약

| 출처 | 수집 | 방식 | 빈도·간격 |
|---|---|---|---|
| 신라면세점 | **자동** | 사이트 목록 API(위스키·와인·사케 카테고리), 비회원 가격 | 하루 1회, 요청 간 5초(robots Crawl-delay), 약 10회 요청 |
| 라쿠텐 이치바 | **자동** | 공식 API (Rakuten Web Service) | 하루 1회, 요청 간 1.1초(API 제한 1초 1회), 100회 요청 |
| 환율 (Frankfurter, ECB 기준) | **자동** | 공개 API, 키 불필요 | 하루 1회, 2회 요청 |
| 빅카메라·요도바시·야마야 | 직접 조사 | `data/manual-prices/*.csv` → `npm run import:manual` | 조사할 때마다 |
| 신세계면세점 | 끔 | — | — |
| 롯데면세점 | 끔 | — | — |
| 현대백화점면세점 | 끔 | — | — |
| 데일리샷 | 끔 | — | — |

공통 원칙: 100종만 저장하고 나머지는 버린다. 하루 1회. 고정 User-Agent `SadodaeBot/0.1 (+https://github.com/bitten-socks/sadodae)`로 누가 요청하는지 밝힌다. 차단 응답(403·406·429)이 오면 다시 시도하지 않고 그날은 멈춘다. **차단을 우회하지 않는다.** 화면에는 출처와 확인 시점을 표시한다(3단계).

## 출처별 근거

### 신라면세점 — 자동 수집
- robots.txt: `User-agent: *` 허용, `Crawl-delay: 5`. 막힌 경로는 `/files/`, `/medias/`, `/estore/_ui/` 등이고 상품 목록은 해당 없음
- 약관 (https://www.shilladfs.com/estore/kr/ko/info/term): 크롤링·자동 수집을 명시한 조항 없음. 제26조②는 회사에 지적재산권이 있는 정보를 사전 승낙 없이 영리목적으로 복제·배포하는 것을 금지한다
- 판단: 가격·상품명은 사실 정보로 보고 100종만 하루 1회 수집, 출처 표시. 상품 설명·리뷰는 가져오지 않는다. 이미지는 파일을 복사하지 않고 원래 주소만 출처와 함께 기록한다
- 가격: `price` = 비회원 현금가(`guestPrice`, USD). 화면에 크게 보이는 가격은 **적립금 사용가**(`mileageDcPrice`)라 적립금이 있어야 낼 수 있다 → `member_price`에 따로 남긴다(예: 조니워커 블루 $215.65 / 적립금 사용 $158.93). 어느 쪽을 국내 비교 기준으로 쓸지는 2단계(§8-②)에서 정한다
- 온라인몰에 없는 제품이 많다(히비키·야마자키 12년 등). 2026-12-18 첫 수집에서 100종 중 28종

### 라쿠텐 이치바 — 자동 수집 (공식 API)
- 2026년 이전 뒤 호출 방식: `https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/20260701`, applicationId(UUID)는 쿼리, accessKey는 `accessKey` 헤더, 등록한 허용 사이트와 같은 Referer. 1초 1회 제한
- **확인 못 한 것:** 공식 문서·이용 규약 페이지(webservice.rakuten.co.jp)가 2026-12-17~18 내내 503. 크레딧 표시 의무, 데이터 저장 기간, 이미지 사용 조건을 아직 확인하지 못했다. 그래서 **라쿠텐 이미지는 가져오지 않는다.** 키를 받을 때 규약을 읽고 이 문서를 고친다
- 앱 등록 화면도 2026-11-09부터 막혀 있다는 보고가 있다(신규 등록 불가, 기존 키는 동작). 등록이 안 되면 일본 측 자동 수집은 직접 조사로만 채운다
- 매장(`stores`)은 라쿠텐 입점 가게(shopCode) 단위로 기록한다

### 신세계면세점 — 끔
- robots.txt: `Allow: /`
- 약관 (https://www.ssgdfs.com/kr/common/initSiteAddInfo?add_type_cd=10): 크롤링 명시 조항 없음. 영리목적 복제 금지 조항은 롯데·신라와 같다
- 프로그램 요청(curl, 브라우저 User-Agent 포함)에 **HTTP 406**을 준다. 봇 차단으로 보고 우회하지 않는다. 사용자는 수집을 원했으나(2026-12-17) 이 이유로 끔. 신세계가 막지 않는 공식 경로(제휴·API)가 생기면 다시 본다
- 참고: 히비키는 "오프라인 매장 전용 브랜드"로 온라인 판매가 없다

### 롯데면세점 — 끔
- robots.txt: 검색엔진·AI 봇만 허용하고 `User-agent: *`는 `Disallow: /`
- 약관 (https://kor.lottedfs.com/kr/footer/getClseList?clseTpCd=01): 크롤링 명시 조항 없음. 제21조② 영리목적 복제 금지

### 현대백화점면세점 — 끔
- robots.txt: 지정 봇만 허용하고 `User-agent: *`는 `Disallow: /`
- 약관 (https://www.hddfs.com/shop/om/consmCont/selectMbshJoinTcnd.do?mbshJoinTcndCd=001): 제7조③-3 매크로 프로그램 사용을 부정한 방법으로 규정. 제23조 광고·사진·이미지·텍스트의 영리 이용 금지

### 데일리샷 — 끔
- robots.txt: `User-agent: *` 허용(`/dashboard/`, `/admin/`, `/ios/`, `/accounts/` 제외)
- 웹에서 비로그인으로 매장별 가격이 보인다 (`/m/item/{id}?item=&seller=`)
- 약관 (https://docs.dailyshot.co/term → 2025-04-22 시행본): 크롤링 명시 조항 없음. 제23조①(11) 회사 동의 없이 영리 목적으로 서비스를 이용하는 행위 금지, (12) 게시물(제휴 업체 정보·사진·리뷰)의 무단 변형·이용 금지
- 경쟁 관계에 가까워 수집하지 않는다(2026-12-17 사용자 결정). 서비스가 커지면 제휴를 제안한다

### 빅카메라·요도바시카메라·야마야 — 직접 조사
- 한국 IP(사용자 PC)와 미국 IP 모두에서 접속 시간 초과 → 해외 IP 차단으로 추정. robots.txt·약관을 읽지 못했다
- GitHub Actions(미국)에서도 접속이 안 될 것으로 보고 자동 수집을 만들지 않았다. 일본 IP로 접속해 막는 것을 피하는 일은 하지 않는다
- 매장·온라인몰에서 본 가격은 `data/manual-prices/`에 CSV로 적는다

### 환율 — Frankfurter (ECB 기준환율)
- https://api.frankfurter.dev — 키 없이 쓰는 공개 API. 유럽중앙은행 기준환율(영업일 1회 공시)
- `fx_rates`에 USD→KRW, JPY→KRW를 하루 1행씩. 주말·휴일에는 직전 영업일 값이 오므로 `published_on`에 실제 공시일을 같이 남긴다
- 은행 고시 환율·카드 환율과 다르다. 2단계에서 "환율 효과" 계산용으로만 쓴다

## 실패 알림

- `.github/workflows/collect.yml`이 매일 03:00 KST에 돈다. 출처 하나라도 실패하거나, 가격이 생긴 제품 수가 직전 성공 실행의 절반 아래면 종료 코드 1
- 예약 워크플로가 실패하면 GitHub가 저장소 소유자에게 이메일을 보낸다
- 실행 기록은 `collect_runs` 테이블, 실행 요약(출처별 수, 새 별칭, 가격 없는 제품)은 Actions 실행 화면에 남는다
