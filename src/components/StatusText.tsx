import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, PauseCircle, XCircle } from 'lucide-react';

interface StatusTextProps {
  status: string;
  delayed?: boolean;
}

export const StatusText: React.FC<StatusTextProps> = ({ status, delayed }) => {
  const effective = delayed && status !== 'Hoàn thành' && status !== 'Tạm dừng' ? 'Chậm tiến độ' : status;

  if (effective === 'Hoàn thành') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>Hoàn thành</span>
      </span>
    );
  }
  if (effective === 'Quá hạn' || effective === 'Chậm tiến độ' || effective === 'Trễ hạn' || effective === 'Quá tải') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{effective}</span>
      </span>
    );
  }
  if (effective === 'Tạm dừng' || effective === 'Bảo trì' || effective === 'Trùng lịch') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 whitespace-nowrap">
        <PauseCircle className="h-3.5 w-3.5 shrink-0" />
        <span>{effective}</span>
      </span>
    );
  }
  if (effective === 'Đang thực hiện' || effective === 'Đang theo dõi' || effective === 'Đang sử dụng') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>{effective}</span>
      </span>
    );
  }
  if (effective === 'Sắp đến hạn') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>{effective}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <span>{effective}</span>
    </span>
  );
};

export const PriorityText: React.FC<{ priority: string }> = ({ priority }) => {
  const color =
    priority === 'Cao'
      ? 'text-red-700 font-semibold'
      : priority === 'Trung bình'
      ? 'text-amber-700 font-medium'
      : 'text-slate-600 font-medium';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{priority}</span>;
};
