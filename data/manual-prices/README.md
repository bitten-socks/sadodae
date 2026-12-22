# 직접 조사 가격

일본 체인(빅카메라·요도바시·야마야)은 해외에서 사이트 접속이 막혀 자동 수집하지 않는다(`docs/sources-terms.md`).
매장이나 온라인몰에서 직접 본 가격을 이 폴더에 CSV로 남기고 DB에 넣는다.

- 파일 이름: `YYYY-MM-DD-<도시 또는 메모>.csv` (예: `2026-12-20-fukuoka.csv`)
- 첫 줄(머리글)은 아래와 똑같이 쓴다. `template.csv`를 복사해서 쓰면 된다
- `product_id`는 제품 id(첫 100종은 `data/catalog.json`의 `id`). **목록에 없는 술은 `new|품목|이름|용량`** 으로 적으면 새로 등록된다 (예: `new|위스키|아란 10년|700`, 품목은 위스키·사케·와인). 이름은 브랜드를 맨 앞에 쓴다. 이미 있는 술과 이름·용량이 같으면 그 술에 붙는다. 비슷한 술이 있으면 넣지 않고 알려 준다 → 같은 술이면 그 id를, 정말 다른 술이면 `new!|위스키|아란 10년|700`처럼 `new!`로 적는다
- `store_code`는 같은 매장이면 늘 같은 값 (예: `biccamera-tenjin`, `yamaya-hakata`)
- `city`: `fukuoka` / `osaka` / `tokyo` / 빈칸(온라인)
- `tax_included`: `true` / `false` / 빈칸
- 쉼표가 들어가는 칸은 큰따옴표로 감싼다

## 100종 체크리스트

`checklist.csv`는 100종이 미리 채워진 빈 양식이다. 조사할 때마다 복사해서 쓰거나 새로 만든다:

```
npm run survey:sheet -- data/manual-prices/2026-12-20-fukuoka.csv
```

- `#`로 시작하는 줄은 안내(한국어명·일본어명·용량)라 무시된다
- 본 제품 줄에만 날짜·매장 코드·매장 이름·도시·가격을 채운다. **가격이 빈 줄은 넣지 않으므로 모르는 제품은 비워 두면 된다**
- ★ 표시는 신라면세점 가격이 있어 바로 국내 대비 비교가 되는 제품(2026-12-18 기준 23종). 우선 조사 대상
- 엑셀로 열어도 되고(UTF-8), 저장할 때 CSV 형식을 유지한다

## 어디서 조사하나

- **매장(주력)**: 빅카메라·요도바시·야마야·돈키호테 등 매대 가격. `city`를 채운다. 촬영 금지 매장에서는 찍지 않는다
- **온라인(한국에서 열림, 2026-12-18 확인)**: 아마존 재팬, 야후 쇼핑, 라쿠텐(사이트), 가격.com, 리커즈 하세가와, 돈키호테, 이온. `city`는 빈칸, `url`에 상품 페이지를 적는다. 매장 가격보다 비싸거나 쌀 수 있으니 `store_code`로 구분한다(예: `amazon-jp`, `hasegawa-online`)
- 빅카메라·요도바시·야마야 온라인몰은 한국에서 열리지 않는다
- 세트·미니어처·한정판이 아니라 카탈로그와 같은 병(용량·숙성 연수)인지 확인한다

## 넣기


```
npm run import:manual -- data/manual-prices/2026-12-20-fukuoka.csv --dry-run
npm run import:manual -- data/manual-prices/2026-12-20-fukuoka.csv
```

넣은 뒤 `npm run compute`로 적정가를 다시 계산한다(매일 03:00 KST 수집 뒤에도 자동으로 계산된다).

## 국내 판매가 조사 양식 (2026-12-22)

```
npm run survey:korea -- data/manual-prices/private/2026-12-26-korea.csv
npm run import:manual -- data/manual-prices/private/2026-12-26-korea.csv --dry-run
npm run import:manual -- data/manual-prices/private/2026-12-26-korea.csv
npm run compute
```

- 첫 줄 `조사 날짜` 옆에 날짜를 적는다. 날짜가 다르면 파일을 새로 만든다
- 술이 줄, 매장이 칸이다. **본 가격만 숫자로 적고 나머지는 비워 둔다.** 행사가는 `79800 행사`
- 매장 칸은 제목을 고치거나 오른쪽에 더한다: 체인 `이마트`, 지점까지 `이마트 성수점`, 그 밖은 지역을 괄호로 `한강주류(서울 마포)`, 모르면 `모름`
- 술을 더하려면 맨 아래 줄의 `product_id`에 제품 id나 `new|위스키|이름|700`을 적는다. 기본 목록은 `data/korea-survey.json`
- 용량이 다르면 다른 술이다. 면세점의 1000ml와 섞지 않는다
- 매장 이름은 화면에 나오지 않는다. 화면에는 매장별 최근 가격의 가운데 값과 매장 수만 보인다

## 사용자가 알려준 국내 가격 확인

```
npm run review:reports
npm run review:reports -- --approve 3,5 --reject 4
npm run compute
```

## 그 밖의 국내 가격

**위 양식(csv 10열)에도 국내 가격을 적을 수 있다.** 신라면세점에 없는 제품은 국내 매장·온라인몰 가격을 `currency`를 `KRW`로 적으면 국내 기준가로 쓴다(`city`는 빈칸, 예: `store_code` = `emart-seongsu`). `JPY`는 일본, `KRW`·`USD`는 국내로 본다.

**국내 조사 파일은 `data/manual-prices/private/`에 둔다.** 저장소가 공개라 이 폴더는 git에 올라가지 않는다. 국내 매장 이름은 화면에 나오지 않는다. 되도록 위의 국내 조사 양식을 쓴다(매장 코드가 자동으로 맞춰져 같은 매장이 두 번 세어지지 않는다).

같은 날짜·매장·제품은 한 번만 들어가므로 다시 실행해도 된다. 넣은 가격은 고치거나 지우지 않는다(원본 보존). 잘못 적었으면 새 날짜로 다시 적는다.
