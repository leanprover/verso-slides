import os
import pytest
import random
import socket
import subprocess
import time
from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

DEFAULT_SITE_DIR = "../_test"
ALL_BROWSERS = ("chromium", "firefox")
# Env var used to share a --browser=random choice between the xdist master
# and its worker processes (workers inherit the env, so they agree).
RANDOM_BROWSER_ENV = "VERSO_TESTS_RANDOM_BROWSER"


def find_free_port():
    """Find an available port by binding to port 0."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def pytest_addoption(parser):
    parser.addoption(
        "--port",
        action="store",
        default=None,
        help="Port for the local test server (default: auto-select)",
    )
    parser.addoption(
        "--site-dir",
        action="store",
        default=DEFAULT_SITE_DIR,
        help="Path to the built site directory",
    )
    parser.addoption(
        "--server-url",
        action="store",
        default=None,
        help="Use an existing server instead of starting one (e.g., http://localhost:3000)",
    )
    parser.addoption(
        "--browser",
        action="store",
        default="all",
        choices=("all", "chromium", "firefox", "random"),
        help=(
            "Which browser(s) to run page-using tests against. "
            "'all' (default) runs every test in both Chromium and Firefox. "
            "'chromium' or 'firefox' picks one. "
            "'random' flips a coin once per session to pick one browser."
        ),
    )


def _resolve_browsers(config):
    """Translate the --browser option into the list of browsers to parametrize over.

    For --browser=random we need every pytest-xdist worker to agree on the
    same coin-flip; otherwise workers collect different parametrized test
    sets and xdist aborts. We stash the pick in an env var so worker
    subprocesses inherit it from the master.
    """
    cached = getattr(config, "_resolved_browsers", None)
    if cached is not None:
        return cached
    opt = config.getoption("--browser")
    if opt == "all":
        browsers = list(ALL_BROWSERS)
    elif opt == "random":
        chosen = os.environ.get(RANDOM_BROWSER_ENV)
        if chosen not in ALL_BROWSERS:
            chosen = random.choice(ALL_BROWSERS)
            os.environ[RANDOM_BROWSER_ENV] = chosen
        browsers = [chosen]
    else:
        browsers = [opt]
    config._resolved_browsers = browsers
    return browsers


def pytest_report_header(config):
    browsers = _resolve_browsers(config)
    mode = config.getoption("--browser")
    return f"browsers: {', '.join(browsers)} (--browser={mode})"


def pytest_generate_tests(metafunc):
    if "browser" in metafunc.fixturenames:
        browsers = _resolve_browsers(metafunc.config)
        metafunc.parametrize(
            "browser", browsers, indirect=True, ids=browsers, scope="session"
        )


@pytest.fixture(scope="session")
def site_dir(request):
    """Resolved path to the built test fixtures directory."""
    d = request.config.getoption("--site-dir")
    return Path(__file__).parent / d


@pytest.fixture(scope="session")
def markup_doc(site_dir):
    """Parse _test/markup/index.html with BeautifulSoup (markup fixture)."""
    html_path = site_dir / "markup" / "index.html"
    assert html_path.exists(), (
        f"Markup fixture not found at {html_path}. Run 'lake exe test-fixtures-build' first."
    )
    with open(html_path) as f:
        return BeautifulSoup(f.read(), "html.parser")


@pytest.fixture(scope="session")
def code_doc(site_dir):
    """Parse _test/code/index.html with BeautifulSoup (code fixture)."""
    html_path = site_dir / "code" / "index.html"
    assert html_path.exists(), (
        f"Code fixture not found at {html_path}. Run 'lake exe test-fixtures-build' first."
    )
    with open(html_path) as f:
        return BeautifulSoup(f.read(), "html.parser")


@pytest.fixture(scope="session")
def paneloption_doc(site_dir):
    """Parse _test/paneloption/index.html with BeautifulSoup (panel-option fixture)."""
    html_path = site_dir / "paneloption" / "index.html"
    assert html_path.exists(), (
        f"Panel-option fixture not found at {html_path}. Run 'lake exe test-fixtures-build' first."
    )
    with open(html_path) as f:
        return BeautifulSoup(f.read(), "html.parser")


@pytest.fixture(scope="session")
def diagramanim_doc(site_dir):
    """Parse _test/diagramanim/index.html with BeautifulSoup (diagram/animation fixture)."""
    html_path = site_dir / "diagramanim" / "index.html"
    assert html_path.exists(), (
        f"DiagramAnim fixture not found at {html_path}. Run 'lake exe test-fixtures-build' first."
    )
    with open(html_path) as f:
        return BeautifulSoup(f.read(), "html.parser")


@pytest.fixture(scope="session")
def theme_doc(site_dir):
    """Parse _test/theme/index.html with BeautifulSoup (custom-theme fixture)."""
    html_path = site_dir / "theme" / "index.html"
    assert html_path.exists(), (
        f"Theme fixture not found at {html_path}. Run 'lake exe test-fixtures-build' first."
    )
    with open(html_path) as f:
        return BeautifulSoup(f.read(), "html.parser")


@pytest.fixture(scope="session")
def server(request, site_dir):
    """Start a local HTTP server for the built site, or use an existing one."""
    external_url = request.config.getoption("--server-url")

    if external_url:
        yield external_url
        return

    port = request.config.getoption("--port")

    if port is None:
        port = find_free_port()
    else:
        port = int(port)

    proc = subprocess.Popen(
        ["python", "-m", "http.server", str(port), "--bind", "127.0.0.1"],
        cwd=site_dir,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1)
    yield f"http://127.0.0.1:{port}"
    proc.terminate()
    proc.wait()


@pytest.fixture(scope="session")
def markup_url(server):
    """Base URL for the markup fixture."""
    return f"{server}/markup"


@pytest.fixture(scope="session")
def code_url(server):
    """Base URL for the code fixture."""
    return f"{server}/code"


@pytest.fixture(scope="session")
def paneloption_url(server):
    """Base URL for the panel-option fixture."""
    return f"{server}/paneloption"


@pytest.fixture(scope="session")
def externalcode_url(server):
    """Base URL for the external-code fixture."""
    return f"{server}/externalcode"


@pytest.fixture(scope="session")
def diagramanim_url(server):
    """Base URL for the diagram/animation fixture."""
    return f"{server}/diagramanim"


@pytest.fixture(scope="session")
def theme_url(server):
    """Base URL for the custom-theme fixture."""
    return f"{server}/theme"


@pytest.fixture(scope="session")
def playwright_instance():
    with sync_playwright() as p:
        yield p


@pytest.fixture(scope="session")
def browser(request, playwright_instance):
    """Browser fixture parametrized by pytest_generate_tests from --browser."""
    browser_type = request.param
    browser = getattr(playwright_instance, browser_type).launch()
    yield browser
    browser.close()


@pytest.fixture
def browser_errors():
    """Errors the browser reported during the test. A test that provokes an
    error on purpose removes it from this list; anything left fails the test."""
    return []


def console_error_text(msg):
    """The text of a console error message, with each logged ``Error`` object
    shown as its name and message.

    Browsers differ in how they stringify a logged ``Error`` object: Chromium
    includes its message and stack, while Firefox reports only its name. The
    message text is recovered from the logged objects themselves so that tests
    can match on it in every browser.
    """
    try:
        parts = [
            arg.evaluate(
                "v => v instanceof Error ? `${v.name}: ${v.message}` : String(v)"
            )
            for arg in msg.args
        ]
    except Exception:
        return msg.text
    return " ".join(parts) if parts else msg.text


@pytest.fixture
def page(browser, browser_errors):
    """A fresh page that records browser errors in ``browser_errors``."""
    page = browser.new_page()
    page.on(
        "console",
        lambda msg: (
            browser_errors.append(f"console.error: {console_error_text(msg)}")
            if msg.type == "error"
            else None
        ),
    )
    page.on("pageerror", lambda exc: browser_errors.append(f"uncaught: {exc}"))
    yield page
    page.close()
    assert not browser_errors, "Browser errors during test:\n" + "\n".join(
        browser_errors
    )


FORCED_LAYOUT_FAILURE = "forced layout failure"


def break_layout(page):
    """Make layout fail after initialization, to exercise the formatting error UI."""
    page.wait_for_function("window.versoVirState === 'ready'")
    page.evaluate(
        f"() => {{ window.formatToHtml = () => {{ throw new Error('{FORCED_LAYOUT_FAILURE}'); }}; }}"
    )


def expect_console_error(page, message):
    """Wait until the expected diagnostic has been normalized by the page fixture."""
    return page.expect_console_message(
        predicate=lambda msg: msg.type == "error" and console_error_text(msg) == message
    )


def take_console_errors(browser_errors, message):
    """Consume only the expected console message; uncaught exceptions stay fatal."""
    expected = f"console.error: {message}"
    matches = [e for e in browser_errors if e == expected]
    for e in matches:
        browser_errors.remove(e)
    return len(matches)


def take_forced_errors(browser_errors):
    return take_console_errors(
        browser_errors,
        f"Lean expression formatting failed Error: {FORCED_LAYOUT_FAILURE}",
    )


_REVEAL_READY_EXPR = (
    "() => !!(window.Reveal && window.Reveal.isReady && window.Reveal.isReady())"
)


def wait_for_reveal_ready(page, timeout=10000):
    """Wait until reveal.js has finished initialising on the current page.

    Replaces the old `wait_for_load_state("networkidle") + wait_for_timeout(1000)`
    combo — polls Reveal.isReady() instead, which resolves as soon as the
    presentation is interactive (usually well under a second).
    """
    page.wait_for_function(_REVEAL_READY_EXPR, timeout=timeout)


def goto_slide_by_title(page, base_url, title):
    """Navigate to a slide by its heading text.

    Uses Reveal.js's slide indexing: finds the section whose heading matches
    *title*, computes its index among top-level sections, and navigates to
    ``#/<index>``.
    """
    page.goto(f"{base_url}/index.html")
    wait_for_reveal_ready(page)
    index = page.evaluate(
        """(title) => {
        const sections = document.querySelectorAll('.slides > section');
        for (let i = 0; i < sections.length; i++) {
            const h = sections[i].querySelector('h1, h2, h3');
            if (h && h.textContent.trim() === title) return i;
        }
        return -1;
    }""",
        title,
    )
    assert index >= 0, f"Slide with title '{title}' not found"
    page.goto(f"{base_url}/index.html#/{index}")
    # Reveal is already ready from the first goto; wait briefly for the
    # slide transition to settle before returning.
    page.wait_for_function(
        "(i) => window.Reveal && window.Reveal.getIndices().h === i",
        arg=index,
    )
    return page.locator(".slides > section").nth(index)


def mathml_texts(math_elements):
    """Return the typeset text of each math element, in document order.

    *math_elements* is a locator for ``code.math`` elements. The text is that of
    the MathML presentation tree, so ``x^2`` gives ``x2``. A math element
    without MathML output gives ``None``.
    """
    return math_elements.evaluate_all(
        """els => els.map(el => {
            const row = el.querySelector('math > semantics > mrow');
            return row ? row.textContent : null;
        })"""
    )


def assert_docstring_markup_is_text(docstring):
    """Check the ``imgTag`` docstring: its HTML tags show as text.

    *docstring* is a locator for the rendered ``.docstring`` element.
    """
    assert docstring.locator("img").count() == 0
    assert docstring.inner_text().count("<img src=x>") == 3
    assert docstring.locator("code").count() == 1


def assert_docstring_structure(docstring):
    """Check the ``bump`` docstring: Markdown became HTML and math is typeset.

    *docstring* is a locator for the rendered ``.docstring`` element.
    """
    # Markdown structure
    assert docstring.locator("p").count() >= 1
    assert docstring.locator("em").count() == 1
    assert docstring.locator("strong").count() == 1
    assert docstring.locator("a[href='https://example.com/map'] code").count() == 1
    assert docstring.locator("ul > li").count() == 2
    block = docstring.locator("pre > code")
    assert block.count() == 1
    assert "#eval bump [1, 2]\n  -- [2, 3]" in block.text_content()
    white_space = block.evaluate("el => getComputedStyle(el).whiteSpace")
    assert white_space.startswith("pre"), white_space

    # Math: every math element is typeset. `\RR` is defined by the document's
    # math prelude.
    assert mathml_texts(docstring.locator("code.math")) == ["x2+y2", "R", "∑i=0ni"]
    assert docstring.locator("code.math.display math[display='block']").count() == 1
    assert docstring.locator("mi[mathvariant='double-struck']").count() == 1

    # Markdown and math delimiters are consumed
    text = docstring.inner_text()
    for syntax in ("**", "`", "$", "~~~", "]("):
        assert syntax not in text, f"literal {syntax!r} in docstring text: {text!r}"


def hold_hover_docs(page):
    """Keep the page's hover data from loading until the test allows it.

    The page's scripts fetch their hover data from ``-verso-docs.json``. After
    this call, those requests stay pending, so the page behaves as if the data
    is still on its way. Call this before navigating to the page.

    The returned function takes no arguments. Calling it completes the pending
    requests, and requests that the page makes afterwards complete normally.
    """
    held = []
    released = False

    def handle(route):
        if released:
            route.continue_()
        else:
            held.append(route)

    def release():
        nonlocal released
        released = True
        for route in held:
            route.continue_()

    page.route("**/-verso-docs.json", handle)
    return release
