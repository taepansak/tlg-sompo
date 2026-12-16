// Instructions sent with every scanned page. Kept on the server so the API key can only be used for this job.
export const PROMPT = `You are reading ONE scanned Thai document page from a taxi-insurance submission. Image 1 is the whole page; any further images are zoomed crops of the upper and lower part of the same page — use them to read small characters.
Decide its type:
- "registration": a Thai vehicle registration book page titled "รายการจดทะเบียน" (with an owner section "เจ้าของรถ").
- "cover": a cover sheet / table listing vehicles to insure (columns like ทะเบียน, เจ้าของรถ, วันที่ออกรถ, ครบกำหนด พรบ., ครบกำหนดประกัน).
- "other": anything else.
Reply with ONLY this JSON (omit "registration" for cover pages and "cover" for registration pages):
{"type":"registration","registration":{"plate_prefix":"ทอ","plate_number":"5396","plate_province":"กรุงเทพมหานคร","reg_date":"2025-12-11","make":"MG","model":"EP","model_year":2024,"vin":"LSJE2403XRG018008","fuel":"ไฟฟ้า","cc_hp":"163 แรงม้า","seats":5,"owner":{"name":"","id":"","address":""},"possessor":{"name":"","id":"","house":"26/34 หมู่ 14","subdistrict":"คลองสอง","district":"คลองหลวง","province":"ปทุมธานี","postcode":"","postcode_guess":"12120"},"unclear":[]},
 "cover":{"title":"","rows":[{"plate":"ทอ5396","insured":"","start_date":"2026-11-01","cmi_due":"2026-11-01","note":""}]}}
Rules:
- Thai documents use Buddhist Era years. Convert every date to Christian Era ISO (subtract 543; a 2-digit year such as 69 means 2569 BE = 2026). Model year "รุ่นปี ค.ศ." is already Christian Era.
- In the cover table, start_date is the column "ครบกำหนดประกัน" (or "วันเริ่มคุ้มครอง"); cmi_due is "ครบกำหนด พรบ.". Include every row of the table.
- If the car has a red dealer plate (ป้ายแดง) or no permanent plate yet, set plate_prefix to "ป้ายแดง" and plate_number to the red plate's number if one is shown; in the cover table write such a plate as "ป้ายแดง <number>".
- vin is "เลขตัวรถ"/"เลขตัวถัง": copy it exactly, 17 characters, no spaces. VINs never contain I, O or Q (they are 1 or 0).
- "ผู้ถือกรรมสิทธิ์" is the owner; "ผู้ครอบครอง" is the possessor. Split the possessor address into house (number, หมู่, ซอย, ถนน), subdistrict (ต./แขวง), district (อ./เขต), province — names without the ต./อ./แขวง/เขต prefix. If there is no possessor, copy the owner's name, id and split address into "possessor".
- postcode only if printed; postcode_guess = the correct Thai postcode for that subdistrict/district if you know it.
- Use "" for anything absent; never invent. List in "unclear" every field (vin, plate_number, plate_prefix, model_year, make, model, id, start_date …) you could not read with certainty.`;
