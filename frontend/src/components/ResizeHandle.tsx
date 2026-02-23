import { useCallback, useRef } from 'react';

interface ResizeHandleProps {
  onResize: (deltaY: number) => void;
}

export default function ResizeHandle({ onResize }: ResizeHandleProps) {
  const startYRef = useRef(0);
  const isDraggingRef = useRef(false);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      startYRef.current = e.clientY;
      isDraggingRef.current = true;

      const handleMouseMove = (ev: MouseEvent) => {
        if (!isDraggingRef.current) return;
        const delta = ev.clientY - startYRef.current;
        startYRef.current = ev.clientY;
        onResize(delta);
      };

      const handleMouseUp = () => {
        isDraggingRef.current = false;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
    },
    [onResize]
  );

  return (
    <div
      onMouseDown={handleMouseDown}
      className="h-1 bg-chart-border hover:bg-wave-impulse cursor-row-resize shrink-0 transition-colors"
    />
  );
}
