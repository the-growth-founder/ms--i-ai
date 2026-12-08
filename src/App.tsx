import { useEffect } from 'react';
import { initMsAiApp } from './msaiEngine';

export default function App() {
  useEffect(() => {
    initMsAiApp();
  }, []);

  return (
    <>
      <div id="app">
        <header className="top">
          <button className="ib" id="menuBtn" aria-label="Menu">
            <svg className="ic" viewBox="0 0 24 24">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <div className="logo" id="logoTop"></div>
          <button className="pill" id="modelBtn">
            Model{' '}
            <svg className="ic" style={{ width: '16px', height: '16px' }} viewBox="0 0 24 24">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </header>
        <main id="thread"></main>
        <footer className="comp">
          <div className="box" id="box">
            <div id="listenBar"></div>
            <div className="qa" id="qa" hidden></div>
            <div className="atts" id="atts" hidden></div>
            <textarea id="inp" rows={1} placeholder="Ask anything..."></textarea>
            <div className="brow">
              <button className="ib" id="plusBtn" aria-label="Add">
                <svg className="ic" viewBox="0 0 24 24">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              <button className="ib globe" id="globeBtn" aria-label="Search options">
                <svg className="ic" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" />
                </svg>
              </button>
              <div className="sp"></div>
              <button className="ib mic" id="micBtn" aria-label="Dictate">
                <svg className="ic" viewBox="0 0 24 24">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>
              <button className="send" id="sendBtn" aria-label="Send">
                <svg className="ic" viewBox="0 0 24 24">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            </div>
          </div>
        </footer>
      </div>
      <input type="file" id="fImg" accept="image/*" multiple hidden />
      <input
        type="file"
        id="fDoc"
        accept=".pdf,.docx,.xlsx,.txt,.md,.csv,.tsv,.json,.html,.htm,.xml,.js,.py,.ts,.css,.log"
        multiple
        hidden
      />
      <input type="file" id="fImport" accept=".json" hidden />
      <div className="scrim" id="drScrim"></div>
      <nav id="drawer"></nav>
      <div className="scrim" id="sheetScrim"></div>
      <div id="sheet"></div>
      <div id="pop"></div>
      <section id="page"></section>
      <section id="voice">
        <div className="vh">
          <button className="ib" id="vMenu" aria-label="Close">
            <svg className="ic" viewBox="0 0 24 24">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <div className="logo" id="logoV"></div>
          <span className="lv">Live Voice</span>
        </div>
        <div className="orb">
          <div className="bars" id="bars"></div>
        </div>
        <div className="vs" id="vState">
          Listening...
        </div>
        <div className="vsub">
          <span>Mic Active</span>
          <i></i>
          <span>Real-time AI</span>
        </div>
        <div className="vtx" id="vText"></div>
        <div className="vbtns">
          <button className="vmute" id="vMute" aria-label="Mute">
            <svg className="ic" style={{ width: '28px', height: '28px' }} viewBox="0 0 24 24">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16" />
            </svg>
          </button>
          <button className="vend" id="vEnd">
            End
          </button>
        </div>
      </section>
      <div id="toast"></div>
      <div id="dlg">
        <div className="dc" id="dlgc"></div>
      </div>
    </>
  );
}
