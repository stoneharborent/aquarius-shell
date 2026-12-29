//! What can be opened: the apps on this computer, folders and links.
//!
//! The program behind the key writes the list (`apps.json`) from the desktop's
//! own one, with the names people read there. Nothing outside of it is ever
//! started.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;

/// One app, or one page of the settings.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct App {
    /// The name of its desktop entry.
    pub id: String,
    pub name: String,
    /// What its windows can say they belong to.
    #[serde(default)]
    pub classes: Vec<String>,
    /// How to start it.
    pub run: Vec<String>,
    /// How to get one more window of it. Nothing: starting it again does that.
    #[serde(default)]
    pub more: Vec<String>,
    /// Other words for it.
    #[serde(default)]
    pub also: Vec<String>,
    /// It always has to be started, because its window can show something else.
    #[serde(default)]
    pub page: bool,
}

/// What opens folders or links. The place is added as the last word.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Way {
    #[serde(default)]
    pub classes: Vec<String>,
    pub run: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Apps {
    pub apps: Vec<App>,
    #[serde(default)]
    pub folders: Way,
    #[serde(default)]
    pub links: Way,
    /// Folders with a name of their own: Downloads, Documents ...
    #[serde(default)]
    pub places: HashMap<String, PathBuf>,
}

/// What to start, and whose window comes of it.
#[derive(Debug, Clone, PartialEq)]
pub struct Wanted {
    /// app, folder or url: the brain's words.
    pub kind: &'static str,
    /// The name of its desktop entry. A folder or an address has none.
    pub id: String,
    pub classes: Vec<String>,
    pub run: Vec<String>,
    /// The same for one more window.
    pub more: Vec<String>,
    /// A window of it that is open already will do.
    pub any_window: bool,
    /// How the window of a folder will be called.
    pub title: Option<String>,
}

impl Wanted {
    /// Whether a window that says this belongs to it.
    pub fn is(&self, class: &str) -> bool {
        self.classes.iter().any(|c| c.eq_ignore_ascii_case(class))
    }
}

fn plain(s: &str) -> String {
    let s = s.trim().to_lowercase();
    let s = s.strip_prefix("the ").unwrap_or(&s);
    let s = [" application", " app", " folder"].iter().find_map(|end| s.strip_suffix(end)).unwrap_or(s);
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl Apps {
    pub fn load(file: &Path) -> Result<Apps, String> {
        let text = fs::read_to_string(file).map_err(|e| format!("{}: {e}", file.display()))?;
        serde_json::from_str(&text).map_err(|e| format!("{}: {e}", file.display()))
    }

    /// The name people read for each app a window can belong to.
    pub fn names(&self) -> HashMap<String, String> {
        let mut names = HashMap::new();
        for a in self.apps.iter().filter(|a| !a.page) {
            for key in a.classes.iter().chain([&a.id]) {
                names.entry(key.to_lowercase()).or_insert_with(|| a.name.clone());
            }
        }
        names
    }

    fn app(&self, said: &str) -> Option<&App> {
        let said = plain(said);
        let rules: [&dyn Fn(&&App) -> bool; 3] = [
            &|a| plain(&a.name) == said,
            &|a| !a.page && a.also.iter().any(|w| plain(w) == said),
            &|a| a.id.to_lowercase() == said,
        ];
        rules.iter().find_map(|rule| self.apps.iter().find(rule))
    }

    /// By what could be the name of a folder as well: another name of a page,
    /// or "Text" for Text Editor, as long as nothing else could be meant.
    fn near(&self, said: &str) -> Option<&App> {
        let said = plain(said);
        if let Some(page) = self.apps.iter().find(|a| a.also.iter().any(|w| plain(w) == said)) {
            return Some(page);
        }
        let mut near = self.apps.iter().filter(|a| {
            let name = plain(&a.name);
            said.len() > 2 && name.split(' ').any(|w| w == said) || name.len() > 2 && said.starts_with(&format!("{name} "))
        });
        near.next().filter(|_| near.next().is_none())
    }

    fn folder(&self, said: &str, home: &Path) -> Option<PathBuf> {
        let path = match said.trim() {
            "~" => Some(home.to_path_buf()),
            s if s.starts_with("~/") => Some(home.join(&s[2..])),
            s if s.starts_with('/') => Some(PathBuf::from(s)),
            _ => None,
        };
        if path.is_some() {
            return path.filter(|p| p.is_dir());
        }
        let name = plain(said);
        let known = self.places.iter().find(|(n, _)| plain(n) == name).map(|(_, p)| p.clone());
        known.filter(|p| p.is_dir()).or_else(|| {
            let mut own = fs::read_dir(home).ok()?.flatten();
            let is = |e: &fs::DirEntry| {
                let n = e.file_name();
                let n = n.to_string_lossy();
                !n.starts_with('.') && plain(&n) == name && e.path().is_dir()
            };
            own.find(is).map(|e| e.path())
        })
    }

    /// What is meant by these words.
    pub fn find(&self, said: &str, home: &Path) -> Result<Wanted, String> {
        let through = |way: &Way, kind, place: String, title| Wanted {
            kind,
            id: String::new(),
            classes: way.classes.clone(),
            run: way.run.iter().cloned().chain([place]).collect(),
            more: Vec::new(),
            any_window: false,
            title,
        };
        let said = said.trim();
        if let Some((scheme, _)) = said.split_once("://") {
            return match scheme.to_lowercase().as_str() {
                "http" | "https" if !self.links.run.is_empty() => Ok(through(&self.links, "url", said.into(), None)),
                _ => Err("open_scheme_refused: only web pages can be opened".into()),
            };
        }
        let folder = self.folder(said, home).filter(|_| !self.folders.run.is_empty());
        let near = || if folder.is_none() { self.near(said) } else { None };
        if let Some(a) = self.app(said).or_else(near) {
            return Ok(Wanted {
                kind: "app",
                id: a.id.clone(),
                classes: a.classes.iter().chain([&a.id]).cloned().collect(),
                run: a.run.clone(),
                more: if a.more.is_empty() { a.run.clone() } else { a.more.clone() },
                any_window: !a.page,
                title: None,
            });
        }
        if let Some(p) = folder {
            let name = if p == home { Some("Home".into()) } else { p.file_name().map(|n| n.to_string_lossy().into_owned()) };
            return Ok(through(&self.folders, "folder", p.to_string_lossy().into_owned(), name));
        }
        Err(format!("open_not_found: there is no app or folder called {said:?} here"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list() -> Apps {
        serde_json::from_str(
            r#"{"apps":[
              {"id":"org.gnome.Nautilus","name":"Files","classes":["org.gnome.Nautilus"],"run":["start","files"],"also":["File Manager"]},
              {"id":"org.gnome.TextEditor","name":"Text Editor","classes":["org.gnome.TextEditor"],"run":["start","text"],"more":["text","--new-window"]},
              {"id":"org.mozilla.firefox","name":"Firefox","classes":["org.mozilla.firefox"],"run":["start","web"],"also":["Web","browser"]},
              {"id":"miracleos-settings","name":"Settings","classes":["miracleos-settings"],"run":["settings"]},
              {"id":"miracleos-settings","name":"Sound settings","classes":["miracleos-settings"],"run":["settings","sound"],"also":["Sound","volume"],"page":true},
              {"id":"com.steam.Steam","name":"Steam","run":["start","steam"]},
              {"id":"com.steam.Link","name":"Steam Link","run":["start","link"]}],
             "folders":{"classes":["org.gnome.Nautilus"],"run":["gio","open"]},
             "links":{"classes":["org.mozilla.firefox"],"run":["gio","open"]}}"#,
        )
        .unwrap()
    }

    #[test]
    fn apps_go_by_the_names_people_use() {
        let (apps, home) = (list(), Path::new("/nonexistent"));
        let run = |said: &str| apps.find(said, home).map(|w| w.run[1..].join(" "));
        for (said, want) in [
            ("Files", "files"),
            ("the files app", "files"),
            ("file manager", "files"),
            ("Text", "text"),
            ("org.gnome.TextEditor", "text"),
            ("web", "web"),
            ("Firefox browser", "web"),
            ("Steam", "steam"),
        ] {
            assert_eq!(run(said).as_deref(), Ok(want), "{said}");
        }
        for unknown in ["Photoshop", "", "e", "../../bin/sh"] {
            assert!(run(unknown).unwrap_err().starts_with("open_not_found:"), "{unknown:?}");
        }
        let page = apps.find("volume", home).unwrap();
        assert_eq!((page.run.join(" ").as_str(), page.any_window), ("settings sound", false));
        assert_eq!(apps.names()["miracleos-settings"], "Settings");
        assert!(apps.find("Steam", home).unwrap().is("com.Steam.steam"));
        let more = |said: &str| apps.find(said, home).unwrap().more.join(" ");
        assert_eq!((more("text").as_str(), more("steam").as_str()), ("text --new-window", "start steam"));
        let id = |said: &str| apps.find(said, home).unwrap().id;
        assert_eq!((id("text").as_str(), id("https://nikonusa.com").as_str()), ("org.gnome.TextEditor", ""));
    }

    #[test]
    fn folders_and_web_pages_open_too() {
        let home = std::env::temp_dir().join(format!("miracle-apps-{}", std::process::id()));
        for d in ["Downloads", "Shoot Day 3", ".hidden", "Sound", "Files", "text"] {
            fs::create_dir_all(home.join(d)).unwrap();
        }
        let mut apps = list();
        apps.places.insert("Pictures".into(), home.join("Shoot Day 3"));
        let find = |said: &str| apps.find(said, &home).map(|w| (w.kind, w.run.last().unwrap().clone()));
        let in_home = |d: &str| Ok(("folder", home.join(d).to_string_lossy().into_owned()));
        assert_eq!(find("downloads folder"), in_home("Downloads"));
        assert_eq!(find("~/Shoot Day 3"), in_home("Shoot Day 3"));
        assert_eq!(find("pictures"), in_home("Shoot Day 3"));
        assert_eq!(find("https://nikonusa.com"), Ok(("url", "https://nikonusa.com".into())));
        let title = |said: &str| apps.find(said, &home).unwrap().title;
        assert_eq!(title("pictures").as_deref(), Some("Shoot Day 3"));
        assert_eq!(title("~").as_deref(), Some("Home"));
        // A folder comes before a page of Settings and before half a name, but not before an app.
        assert_eq!(find("Sound"), in_home("Sound"));
        assert_eq!(find("my text folder"), Err("open_not_found: there is no app or folder called \"my text folder\" here".into()));
        assert_eq!(find("text folder"), in_home("text"));
        for (said, run) in [("Files", "files"), ("Sound settings", "sound"), ("volume", "sound"), ("Text Editor", "text")] {
            assert_eq!(find(said), Ok(("app", run.into())), "{said}");
        }
        assert_eq!(title("https://nikonusa.com"), None);
        assert!(find(".hidden").is_err());
        assert!(find("~/nowhere").is_err());
        assert!(find("file:///etc/passwd").unwrap_err().starts_with("open_scheme_refused:"));
        fs::remove_dir_all(&home).unwrap();
    }
}
