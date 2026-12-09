import type { KeyboardEventHandler, ReactNode, Ref } from 'react';

export function EditorStage({ label, toolbar, scrollable, viewportRef, onKeyDown, testId, children }: {
    label: string; toolbar?: ReactNode; scrollable?: boolean; viewportRef?: Ref<HTMLDivElement>;
    onKeyDown?: KeyboardEventHandler<HTMLElement>; testId?: string; children: ReactNode;
}) {
    return <section className="studio-workbench" aria-label={label} onKeyDown={onKeyDown} data-testid={testId}>
        {toolbar}
        <div className="studio-stage" data-scrollable={!!scrollable} ref={viewportRef}>{children}</div>
    </section>;
}
