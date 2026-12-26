//! Opens a streaming site's search in the default browser, so a phone can
//! start something new without the trackpad.

use crate::protocol::Site;

/// The search page for `query` on `site`, or its home page when the query is empty.
pub fn url(site: Site, query: Option<&str>) -> String {
    let (home, search) = match site {
        Site::Netflix => ("https://www.netflix.com/", "https://www.netflix.com/search?q="),
        Site::Youtube => ("https://www.youtube.com/", "https://www.youtube.com/results?search_query="),
        Site::Prime => ("https://www.primevideo.com/", "https://www.primevideo.com/search/ref=atv_nb_sug?phrase="),
        Site::Hotstar => ("https://www.hotstar.com/in", "https://www.hotstar.com/in/explore?search_query="),
    };
    match query.map(str::trim).filter(|q| !q.is_empty()) {
        Some(q) => format!("{search}{}", urlencoding::encode(q)),
        None => home.to_string(),
    }
}

/// Hands `url` to the system: `open` on macOS, `cmd /C start` on Windows
/// (the `open` crate escapes it for cmd), xdg-open on Linux. Blocks until
/// the launcher returns.
pub fn in_browser(url: &str) -> anyhow::Result<()> {
    open::that(url).map_err(|e| anyhow::anyhow!("couldn't open the browser: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_search_urls() {
        assert_eq!(url(Site::Netflix, Some("dark")), "https://www.netflix.com/search?q=dark");
        assert_eq!(
            url(Site::Youtube, Some("lofi beats & rain")),
            "https://www.youtube.com/results?search_query=lofi%20beats%20%26%20rain"
        );
        assert_eq!(
            url(Site::Prime, Some("the boys")),
            "https://www.primevideo.com/search/ref=atv_nb_sug?phrase=the%20boys"
        );
        assert_eq!(url(Site::Hotstar, Some("cricket")), "https://www.hotstar.com/in/explore?search_query=cricket");
    }

    #[test]
    fn empty_query_opens_the_home_page() {
        assert_eq!(url(Site::Netflix, None), "https://www.netflix.com/");
        assert_eq!(url(Site::Youtube, Some("  ")), "https://www.youtube.com/");
    }
}
