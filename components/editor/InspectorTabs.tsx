import { Crop, LayoutGrid, Palette, Sliders, Wand2 } from 'lucide-react';
import type { ReactNode } from 'react';

const tools = [
    { id: 'layouts', label: 'Layouts', icon: LayoutGrid },
    { id: 'adjust', label: 'Adjust', icon: Sliders },
    { id: 'filters', label: 'Filters', icon: Wand2 },
    { id: 'format', label: 'Format', icon: Crop },
    { id: 'style', label: 'Style', icon: Palette },
] as const;

export type EditorTab = typeof tools[number]['id'];

export function InspectorTabs({ active, onChange, children }: {
    active: EditorTab; onChange: (tab: EditorTab) => void; children: ReactNode;
}) {
    return <>
        <div className="inspector-tabs" role="tablist" aria-label="Editing tools"
            onKeyDown={event => {
                const current = tools.findIndex(tool => tool.id === active);
                let next: number;
                switch (event.key) {
                    case 'Home': next = 0; break;
                    case 'End': next = tools.length - 1; break;
                    case 'ArrowLeft': next = (current + tools.length - 1) % tools.length; break;
                    case 'ArrowRight': next = (current + 1) % tools.length; break;
                    default: return;
                }
                event.preventDefault();
                onChange(tools[next].id);
                event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next].focus();
            }}>
            {tools.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" id={`editor-tab-${id}`}
                aria-selected={id === active} aria-controls="editor-tool-panel" tabIndex={id === active ? 0 : -1}
                className="inspector-tab" onClick={() => onChange(id)}>
                <Icon aria-hidden="true" /><span>{label}</span>
            </button>)}
        </div>
        <div role="tabpanel" id="editor-tool-panel" aria-labelledby={`editor-tab-${active}`}>{children}</div>
    </>;
}
