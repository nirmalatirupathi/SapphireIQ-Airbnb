import {
  Bot,
  Brain,
  Activity,
  ClipboardList,
  LayoutDashboard,
  MessageSquareText,
  Plug,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react'

export type Page =
  | 'overview'
  | 'chat'
  | 'tools'
  | 'agents'
  | 'collaboration'
  | 'memory'
  | 'workflows'
  | 'approvals'
  | 'decisions'
  | 'history'
  | 'monitoring'
  | 'settings'

interface SidebarProps {
  activePage: Page
  onNavigate: (page: Page) => void
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={() => onNavigate('overview')}>
        <span className="brand-mark">
          <Sparkles size={18} />
        </span>
        <span className="brand-copy">
          <strong>concord</strong>
          <span>AGENT PLATFORM</span>
        </span>
      </a>

      <div className="workspace-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        <button
          className={`nav-item ${activePage === 'overview' ? 'is-active' : ''}`}
          onClick={() => onNavigate('overview')}
          aria-current={activePage === 'overview' ? 'page' : undefined}
        >
          <LayoutDashboard size={18} />
          <span>Overview</span>
        </button>
        <button
          className={`nav-item ${activePage === 'chat' ? 'is-active' : ''}`}
          onClick={() => onNavigate('chat')}
          aria-current={activePage === 'chat' ? 'page' : undefined}
        >
          <MessageSquareText size={18} />
          <span>AI Agent Chat</span>
          <span className="nav-indicator" aria-hidden="true" />
        </button>
        <button
          className={`nav-item ${activePage === 'tools' ? 'is-active' : ''}`}
          onClick={() => onNavigate('tools')}
          aria-current={activePage === 'tools' ? 'page' : undefined}
        >
          <Plug size={18} />
          <span>Tool Integration</span>
        </button>
        <button
          className={`nav-item ${activePage === 'agents' ? 'is-active' : ''}`}
          onClick={() => onNavigate('agents')}
          aria-current={activePage === 'agents' ? 'page' : undefined}
        >
          <Bot size={18} />
          <span>Agent Management</span>
        </button>
        <button
          className={`nav-item ${activePage === 'collaboration' ? 'is-active' : ''}`}
          onClick={() => onNavigate('collaboration')}
          aria-current={activePage === 'collaboration' ? 'page' : undefined}
        >
          <Workflow size={18} />
          <span>Collaboration</span>
        </button>
        <button
          className={`nav-item ${activePage === 'memory' ? 'is-active' : ''}`}
          onClick={() => onNavigate('memory')}
          aria-current={activePage === 'memory' ? 'page' : undefined}
        >
          <Brain size={18} />
          <span>Memory Management</span>
        </button>
        <button className={`nav-item ${activePage === 'workflows' ? 'is-active' : ''}`} onClick={() => onNavigate('workflows')} aria-current={activePage === 'workflows' ? 'page' : undefined}>
          <Workflow size={18} /><span>Workflow Automation</span>
        </button>
        <button className={`nav-item ${activePage === 'approvals' ? 'is-active' : ''}`} onClick={() => onNavigate('approvals')} aria-current={activePage === 'approvals' ? 'page' : undefined}>
          <ShieldCheck size={18} /><span>Approval Inbox</span>
        </button>
        <button className={`nav-item ${activePage === 'decisions' ? 'is-active' : ''}`} onClick={() => onNavigate('decisions')} aria-current={activePage === 'decisions' ? 'page' : undefined}>
          <Scale size={18} /><span>Decision Intelligence</span>
        </button>
        <button className={`nav-item ${activePage === 'history' ? 'is-active' : ''}`} onClick={() => onNavigate('history')} aria-current={activePage === 'history' ? 'page' : undefined}>
          <ClipboardList size={18} /><span>Execution History</span>
        </button>
        <button className={`nav-item ${activePage === 'monitoring' ? 'is-active' : ''}`} onClick={() => onNavigate('monitoring')} aria-current={activePage === 'monitoring' ? 'page' : undefined}>
          <Activity size={18} /><span>Monitoring & Analytics</span>
        </button>
        <button className={`nav-item ${activePage === 'settings' ? 'is-active' : ''}`} onClick={() => onNavigate('settings')} aria-current={activePage === 'settings' ? 'page' : undefined}>
          <Settings size={18} /><span>Settings</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <div className="agent-presence">
          <span className="presence-icon">
            <Bot size={17} />
          </span>
          <span>
            <strong>Agent Coordination</strong>
            <small>Four agents active</small>
          </span>
          <span className="online-dot" aria-label="Agent ready" />
        </div>
        <div className="sidebar-version">Milestone 4 · Governed workflows</div>
      </div>
    </aside>
  )
}
