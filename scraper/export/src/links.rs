//! Resolve JSON strings directly into IDs, borrowing the deserializer's input.
use ahash::AHashMap;
use serde::de::{self, DeserializeSeed, Deserializer, MapAccess, SeqAccess, Visitor};
use std::fmt;

type Resolved = (Vec<u32>, Vec<(usize, String)>);
struct Link<'a> {
    urls: &'a AHashMap<String, u32>,
    targets: &'a mut Vec<u32>,
    missing: &'a mut Vec<(usize, String)>,
}
impl Link<'_> {
    fn string(&mut self, value: &str) {
        if let Some(id) = self.urls.get(value) {
            self.targets.push(*id);
        } else {
            self.missing.push((self.targets.len(), value.to_owned()));
            self.targets.push(u32::MAX);
        }
    }
}
impl<'de> DeserializeSeed<'de> for Link<'_> {
    type Value = ();
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<(), D::Error> {
        d.deserialize_any(self)
    }
}
impl<'de> Visitor<'de> for Link<'_> {
    type Value = ();
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("any JSON value")
    }
    fn visit_str<E: de::Error>(mut self, v: &str) -> Result<(), E> {
        self.string(v);
        Ok(())
    }
    fn visit_unit<E: de::Error>(self) -> Result<(), E> {
        Ok(())
    }
    fn visit_bool<E: de::Error>(self, _: bool) -> Result<(), E> {
        Ok(())
    }
    fn visit_i64<E: de::Error>(self, _: i64) -> Result<(), E> {
        Ok(())
    }
    fn visit_u64<E: de::Error>(self, _: u64) -> Result<(), E> {
        Ok(())
    }
    fn visit_f64<E: de::Error>(self, _: f64) -> Result<(), E> {
        Ok(())
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<(), A::Error> {
        // Use Value for ignored nested data to retain serde_json's recursion
        // limit and numeric validation, including rejection of the entire list.
        while a.next_element::<serde_json::Value>()?.is_some() {}
        Ok(())
    }
    fn visit_map<A: MapAccess<'de>>(self, mut a: A) -> Result<(), A::Error> {
        while a.next_entry::<String, serde_json::Value>()?.is_some() {}
        Ok(())
    }
}
struct Links<'a>(&'a AHashMap<String, u32>);
impl<'de> DeserializeSeed<'de> for Links<'_> {
    type Value = Resolved;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<Resolved, D::Error> {
        d.deserialize_seq(self)
    }
}
impl<'de> Visitor<'de> for Links<'_> {
    type Value = Resolved;
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("an array")
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Resolved, A::Error> {
        let mut targets = Vec::new();
        let mut missing = Vec::new();
        while a
            .next_element_seed(Link {
                urls: self.0,
                targets: &mut targets,
                missing: &mut missing,
            })?
            .is_some()
        {}
        Ok((targets, missing))
    }
}
pub fn resolve(raw: &str, urls: &AHashMap<String, u32>) -> Resolved {
    let mut deserializer = serde_json::Deserializer::from_str(raw);
    // No dictionary mutations occur until the complete JSON document validates.
    Links(urls)
        .deserialize(&mut deserializer)
        .and_then(|v| deserializer.end().map(|_| v))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matches_existing_json_semantics() {
        let mut cases = vec![
            r#"["A","B","A"]"#.to_owned(),
            r#"[null,1,true,{},[],"a\"b","\u0063","é"]"#.into(),
            r#"["A",]"#.into(),
            r#"["A",false] trailing"#.into(),
            r#"{"a":"B"}"#.into(),
            "null".into(),
            "[]".into(),
            r#"["A",{"a":[1,2]}]"#.into(),
            r#"["A",1e400]"#.into(),
        ];
        for depth in [125, 126, 127, 128, 129, 256] {
            cases.push(format!(
                "[\"A\",{}0{}]",
                "[".repeat(depth),
                "]".repeat(depth)
            ));
        }
        let urls = AHashMap::from_iter([("A".to_owned(), 0), ("B".to_owned(), 1)]);
        for raw in cases {
            let old: Vec<serde_json::Value> = serde_json::from_str(&raw).unwrap_or_default();
            let expected: Vec<_> = old.iter().filter_map(|v| v.as_str()).collect();
            let (mut targets, missing) = resolve(&raw, &urls);
            let mut decoded: Vec<String> = targets
                .drain(..)
                .map(|id| match id {
                    0 => "A".to_owned(),
                    1 => "B".to_owned(),
                    _ => String::new(),
                })
                .collect();
            for (position, url) in missing {
                decoded[position] = url;
            }
            assert_eq!(decoded, expected, "{raw}");
        }
    }
}
