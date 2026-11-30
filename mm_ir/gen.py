import json,sys,re
# usage: gen.py file.json -> prints SQL
docs=json.load(open(sys.argv[1]))
rows=[]
for slug,d in docs:
    assert re.fullmatch(r'[a-z0-9-]+',slug),slug
    for k in ["nom","trad","genre","fp","ca","pv","dv","vitesse","carac","details","traits","actions","reactions","role","source"]:
        assert k in d,(slug,k)
    assert len(d["carac"])==6
    assert re.fullmatch(r'📖 MM p\. \d+',d["source"]),slug
    j=json.dumps(d,ensure_ascii=False)
    assert '$lc$' not in j
    rows.append(f"('regles-dnd/monstres/{slug}','regles-dnd/monstres','{slug}',$lc${j}$lc$::jsonb)")
print("insert into public.docs (path, parent, id, data) values\n"+",\n".join(rows)+"\non conflict (path) do update set data = excluded.data, updated_at = now();")
print(len(rows),file=sys.stderr)
