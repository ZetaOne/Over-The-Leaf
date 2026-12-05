// Every theme is a set of CSS variables. The UI and the editor's syntax
// highlighting both read these variables, so adding a theme = adding one entry.

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  vars: Record<string, string>;
}

const base = (dark: boolean, v: Record<string, string>): Record<string, string> => ({
  '--radius': '6px',
  '--shadow': dark ? '0 8px 30px rgba(0,0,0,.5)' : '0 8px 30px rgba(0,0,0,.15)',
  ...v,
});

export const THEMES: Theme[] = [
  {
    id: 'leaf-light', name: 'Leaf (light)', dark: false,
    vars: base(false, {
      '--bg': '#ffffff', '--bg-2': '#f4f5f4', '--bg-3': '#e7eae8', '--panel': '#fafbfa',
      '--fg': '#1f2a24', '--fg-2': '#5a6a61', '--border': '#d6ddd9', '--accent': '#138a36',
      '--accent-fg': '#ffffff', '--danger': '#c62828', '--warn': '#b26a00', '--info': '#1565c0',
      '--sel': '#cfe8d6', '--line': '#f1f6f2', '--cursor': '#138a36',
      '--syn-cmd': '#1a5fb4', '--syn-env': '#8a2be2', '--syn-math': '#a3501b', '--syn-comment': '#7d8b84',
      '--syn-brace': '#9c3a3a', '--syn-string': '#2e7d32', '--syn-num': '#a3501b', '--syn-key': '#6a1b9a',
    }),
  },
  {
    id: 'leaf-dark', name: 'Leaf (dark)', dark: true,
    vars: base(true, {
      '--bg': '#1b201d', '--bg-2': '#232a26', '--bg-3': '#2d3530', '--panel': '#1f2622',
      '--fg': '#dfe7e2', '--fg-2': '#9aaba1', '--border': '#36413b', '--accent': '#4cc36f',
      '--accent-fg': '#0d1a12', '--danger': '#ef5350', '--warn': '#ffb74d', '--info': '#64b5f6',
      '--sel': '#2f5a3d', '--line': '#222a25', '--cursor': '#4cc36f',
      '--syn-cmd': '#7cb7ff', '--syn-env': '#d19cff', '--syn-math': '#ffb86b', '--syn-comment': '#6f8077',
      '--syn-brace': '#ff8a80', '--syn-string': '#a5d6a7', '--syn-num': '#ffb86b', '--syn-key': '#ce93d8',
    }),
  },
  {
    id: 'solarized-light', name: 'Solarized Light', dark: false,
    vars: base(false, {
      '--bg': '#fdf6e3', '--bg-2': '#eee8d5', '--bg-3': '#e4dcc4', '--panel': '#f7f0dc',
      '--fg': '#586e75', '--fg-2': '#839496', '--border': '#d9d1b8', '--accent': '#268bd2',
      '--accent-fg': '#fdf6e3', '--danger': '#dc322f', '--warn': '#b58900', '--info': '#268bd2',
      '--sel': '#e6dfc6', '--line': '#f5eed8', '--cursor': '#d33682',
      '--syn-cmd': '#268bd2', '--syn-env': '#6c71c4', '--syn-math': '#cb4b16', '--syn-comment': '#93a1a1',
      '--syn-brace': '#dc322f', '--syn-string': '#2aa198', '--syn-num': '#d33682', '--syn-key': '#859900',
    }),
  },
  {
    id: 'solarized-dark', name: 'Solarized Dark', dark: true,
    vars: base(true, {
      '--bg': '#002b36', '--bg-2': '#073642', '--bg-3': '#0d4250', '--panel': '#01313d',
      '--fg': '#93a1a1', '--fg-2': '#657b83', '--border': '#174652', '--accent': '#2aa198',
      '--accent-fg': '#002b36', '--danger': '#dc322f', '--warn': '#b58900', '--info': '#268bd2',
      '--sel': '#0f4b5a', '--line': '#04313c', '--cursor': '#d33682',
      '--syn-cmd': '#268bd2', '--syn-env': '#6c71c4', '--syn-math': '#cb4b16', '--syn-comment': '#586e75',
      '--syn-brace': '#dc322f', '--syn-string': '#2aa198', '--syn-num': '#d33682', '--syn-key': '#859900',
    }),
  },
  {
    id: 'dracula', name: 'Dracula', dark: true,
    vars: base(true, {
      '--bg': '#282a36', '--bg-2': '#21222c', '--bg-3': '#343746', '--panel': '#252631',
      '--fg': '#f8f8f2', '--fg-2': '#a4a7c0', '--border': '#3c3f52', '--accent': '#bd93f9',
      '--accent-fg': '#21222c', '--danger': '#ff5555', '--warn': '#f1fa8c', '--info': '#8be9fd',
      '--sel': '#44475a', '--line': '#2d2f3d', '--cursor': '#f8f8f2',
      '--syn-cmd': '#8be9fd', '--syn-env': '#ff79c6', '--syn-math': '#ffb86c', '--syn-comment': '#6272a4',
      '--syn-brace': '#ff79c6', '--syn-string': '#f1fa8c', '--syn-num': '#bd93f9', '--syn-key': '#50fa7b',
    }),
  },
  {
    id: 'nord', name: 'Nord', dark: true,
    vars: base(true, {
      '--bg': '#2e3440', '--bg-2': '#3b4252', '--bg-3': '#434c5e', '--panel': '#323946',
      '--fg': '#e5e9f0', '--fg-2': '#a9b1c0', '--border': '#4c566a', '--accent': '#88c0d0',
      '--accent-fg': '#2e3440', '--danger': '#bf616a', '--warn': '#ebcb8b', '--info': '#81a1c1',
      '--sel': '#434c5e', '--line': '#323946', '--cursor': '#d8dee9',
      '--syn-cmd': '#81a1c1', '--syn-env': '#b48ead', '--syn-math': '#d08770', '--syn-comment': '#616e88',
      '--syn-brace': '#bf616a', '--syn-string': '#a3be8c', '--syn-num': '#b48ead', '--syn-key': '#8fbcbb',
    }),
  },
  {
    id: 'monokai', name: 'Monokai', dark: true,
    vars: base(true, {
      '--bg': '#272822', '--bg-2': '#1e1f1c', '--bg-3': '#3e3d32', '--panel': '#23241f',
      '--fg': '#f8f8f2', '--fg-2': '#a59f85', '--border': '#3e3d32', '--accent': '#a6e22e',
      '--accent-fg': '#272822', '--danger': '#f92672', '--warn': '#e6db74', '--info': '#66d9ef',
      '--sel': '#49483e', '--line': '#2f302a', '--cursor': '#f8f8f0',
      '--syn-cmd': '#66d9ef', '--syn-env': '#f92672', '--syn-math': '#fd971f', '--syn-comment': '#75715e',
      '--syn-brace': '#f92672', '--syn-string': '#e6db74', '--syn-num': '#ae81ff', '--syn-key': '#a6e22e',
    }),
  },
  {
    id: 'github-light', name: 'GitHub Light', dark: false,
    vars: base(false, {
      '--bg': '#ffffff', '--bg-2': '#f6f8fa', '--bg-3': '#eaeef2', '--panel': '#f6f8fa',
      '--fg': '#1f2328', '--fg-2': '#656d76', '--border': '#d0d7de', '--accent': '#0969da',
      '--accent-fg': '#ffffff', '--danger': '#cf222e', '--warn': '#9a6700', '--info': '#0969da',
      '--sel': '#ddf4ff', '--line': '#f6f8fa', '--cursor': '#0969da',
      '--syn-cmd': '#0550ae', '--syn-env': '#8250df', '--syn-math': '#953800', '--syn-comment': '#6e7781',
      '--syn-brace': '#cf222e', '--syn-string': '#0a3069', '--syn-num': '#0550ae', '--syn-key': '#116329',
    }),
  },
  {
    id: 'sepia', name: 'Sepia (paper)', dark: false,
    vars: base(false, {
      '--bg': '#f8f1e3', '--bg-2': '#efe5d0', '--bg-3': '#e5d8bd', '--panel': '#f3ead7',
      '--fg': '#433422', '--fg-2': '#7a6a55', '--border': '#dccdaf', '--accent': '#8b5e34',
      '--accent-fg': '#f8f1e3', '--danger': '#a12d2d', '--warn': '#8a6100', '--info': '#3b6a8f',
      '--sel': '#e8d9b8', '--line': '#f2e9d6', '--cursor': '#8b5e34',
      '--syn-cmd': '#3b6a8f', '--syn-env': '#7b4f8f', '--syn-math': '#a35a1c', '--syn-comment': '#9b8b74',
      '--syn-brace': '#a12d2d', '--syn-string': '#55752f', '--syn-num': '#a35a1c', '--syn-key': '#55752f',
    }),
  },
  {
    id: 'high-contrast', name: 'High Contrast', dark: true,
    vars: base(true, {
      '--bg': '#000000', '--bg-2': '#0a0a0a', '--bg-3': '#1a1a1a', '--panel': '#050505',
      '--fg': '#ffffff', '--fg-2': '#d0d0d0', '--border': '#ffffff', '--accent': '#ffff00',
      '--accent-fg': '#000000', '--danger': '#ff4040', '--warn': '#ffd000', '--info': '#40c0ff',
      '--sel': '#264f78', '--line': '#111111', '--cursor': '#ffff00',
      '--syn-cmd': '#40c0ff', '--syn-env': '#ff80ff', '--syn-math': '#ffb000', '--syn-comment': '#a0a0a0',
      '--syn-brace': '#ff6060', '--syn-string': '#80ff80', '--syn-num': '#ffb000', '--syn-key': '#80ff80',
    }),
  },
];

export function applyTheme(id: string): Theme {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.dark ? 'dark' : 'light';
  return theme;
}
