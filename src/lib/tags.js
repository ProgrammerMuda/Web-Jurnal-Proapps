// Rapikan: pisahkan di koma, buang spasi, kosong, dan duplikat (tanpa beda huruf besar-kecil).
export function cleanTags(values) {
  const seen = new Set();
  return (values ?? []).flatMap((v) => String(v).split(',')).reduce((out, v) => {
    const t = v.trim();
    const key = t.toLocaleLowerCase('id-ID');
    if (t && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
    return out;
  }, []);
}
