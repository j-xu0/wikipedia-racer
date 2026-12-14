//! Keep small exports in bounded RAM; spill larger ones to a private file.
use anyhow::Result;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Seek, Write};
use std::path::{Path, PathBuf};

pub enum Spool {
    Memory {
        ids: Vec<u32>,
        dir: PathBuf,
        limit: usize,
    },
    Disk(BufWriter<File>),
}
pub enum Reader {
    Memory(std::vec::IntoIter<u32>),
    Disk(BufReader<File>),
}
impl Spool {
    pub fn new(dir: &Path) -> Self {
        Self::memory(dir, 128 * 1024 * 1024)
    }
    fn memory(dir: &Path, limit: usize) -> Self {
        Self::Memory {
            ids: Vec::new(),
            dir: dir.to_owned(),
            limit,
        }
    }
    pub fn push(&mut self, id: u32) -> Result<()> {
        if let Self::Memory { ids, dir, limit } = self {
            if ids.len() < *limit {
                ids.push(id);
                return Ok(());
            }
            let mut file = BufWriter::with_capacity(512 * 1024, tempfile::tempfile_in(dir)?);
            for value in ids.iter() {
                file.write_all(&value.to_le_bytes())?;
            }
            *self = Self::Disk(file);
        }
        if let Self::Disk(file) = self {
            file.write_all(&id.to_le_bytes())?;
        }
        Ok(())
    }
    pub fn reader(self) -> Result<Reader> {
        match self {
            Self::Memory { ids, .. } => Ok(Reader::Memory(ids.into_iter())),
            Self::Disk(mut writer) => {
                writer.flush()?;
                let mut file = writer.into_inner()?;
                file.rewind()?;
                Ok(Reader::Disk(BufReader::with_capacity(512 * 1024, file)))
            }
        }
    }
}
impl Reader {
    pub fn next_id(&mut self) -> Result<usize> {
        Ok(match self {
            Self::Memory(ids) => ids
                .next()
                .ok_or_else(|| anyhow::anyhow!("Truncated integer spool"))?,
            Self::Disk(reader) => {
                let mut bytes = [0; 4];
                reader.read_exact(&mut bytes)?;
                u32::from_le_bytes(bytes)
            }
        } as usize)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn memory_and_spill_have_identical_order() -> Result<()> {
        let dir = tempfile::tempdir()?;
        for limit in [0, 2, 10] {
            let mut spool = Spool::memory(dir.path(), limit);
            for id in [0, u32::MAX, 42, 5] {
                spool.push(id)?;
            }
            let mut reader = spool.reader()?;
            for id in [0, u32::MAX, 42, 5] {
                assert_eq!(reader.next_id()?, id as usize);
            }
            assert!(reader.next_id().is_err());
        }
        Ok(())
    }
}
