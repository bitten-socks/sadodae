# 직접 조사 가격

일본 체인(빅카메라·요도바시·야마야)은 해외에서 사이트 접속이 막혀 자동 수집하지 않는다(`docs/sources-terms.md`).
매장이나 온라인몰에서 직접 본 가격을 이 폴더에 CSV로 남기고 DB에 넣는다.

- 파일 이름: `YYYY-MM-DD-<도시 또는 메모>.csv` (예: `2026-12-20-fukuoka.csv`)
- 첫 줄(머리글)은 아래와 똑같이 쓴다. `template.csv`를 복사해서 쓰면 된다
- `product_id`는 `data/catalog.json`의 `id`
- `store_code`는 같은 매장이면 늘 같은 값 (예: `biccamera-tenjin`, `yamaya-hakata`)
- `city`: `fukuoka` / `osaka` / `tokyo` / 빈칸(온라인)
- `tax_included`: `true` / `false` / 빈칸
- 쉼표가 들어가는 칸은 큰따옴표로 감싼다

넣기:

```
npm run import:manual -- data/manual-prices/2026-12-20-fukuoka.csv --dry-run
npm run import:manual -- data/manual-prices/2026-12-20-fukuoka.csv
```

같은 날짜·매장·제품은 한 번만 들어가므로 다시 실행해도 된다. 넣은 가격은 고치거나 지우지 않는다(원본 보존). 잘못 적었으면 새 날짜로 다시 적는다.
