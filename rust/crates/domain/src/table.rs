use alloc::vec::Vec;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Table<K, V>(Vec<(K, V)>);

pub(crate) fn entry_of<'a, K: PartialEq, V>(entries: &'a [(K, V)], key: &K) -> Option<&'a V> {
    let found = entries.iter().find(|(held, _)| held == key);
    found.map(|(_, value)| value)
}

impl<K, V> Default for Table<K, V> {
    fn default() -> Self {
        Self(Vec::new())
    }
}

impl<K: Copy + PartialEq, V> Table<K, V> {
    pub fn get(&self, key: K) -> Option<&V> {
        entry_of(&self.0, &key)
    }

    pub fn get_mut(&mut self, key: K) -> Option<&mut V> {
        self.0
            .iter_mut()
            .find(|(held, _)| *held == key)
            .map(|(_, value)| value)
    }

    pub fn has(&self, key: K) -> bool {
        self.get(key).is_some()
    }

    pub fn set(&mut self, key: K, value: V) {
        match self.get_mut(key) {
            Some(held) => *held = value,
            None => self.0.push((key, value)),
        }
    }

    pub fn remove(&mut self, key: K) {
        self.0.retain(|(held, _)| *held != key);
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn iter(&self) -> impl Iterator<Item = (K, &V)> {
        self.0.iter().map(|(key, value)| (*key, value))
    }

    pub fn iter_mut(&mut self) -> impl Iterator<Item = (K, &mut V)> {
        self.0.iter_mut().map(|(key, value)| (*key, value))
    }

    pub fn or_default(&mut self, key: K) -> Option<&mut V>
    where
        V: Default,
    {
        if !self.has(key) {
            self.0.push((key, V::default()));
        }
        self.get_mut(key)
    }
}

impl<K: Copy + PartialEq> Table<K, i32> {
    pub fn count(&self, key: K) -> i32 {
        self.get(key).copied().unwrap_or(0)
    }

    pub fn add(&mut self, key: K, amount: i32) {
        self.set(key, self.count(key).saturating_add(amount));
    }
}

impl<K: Copy + PartialEq, V> FromIterator<(K, V)> for Table<K, V> {
    fn from_iter<I: IntoIterator<Item = (K, V)>>(pairs: I) -> Self {
        let mut table = Self::default();
        for (key, value) in pairs {
            table.set(key, value);
        }
        table
    }
}
