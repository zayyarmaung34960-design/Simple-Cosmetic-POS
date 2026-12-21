import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected runtime error' };
  }

  componentDidCatch(error, info) {
    console.error('Application Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-ivory-100 flex items-center justify-center p-4">
          <div className="bg-white border border-ivory-300 rounded-2xl max-w-md w-full p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-bold text-plum-900 text-base">စနစ်အမှားတစ်ခု ဖြစ်ပွားပါသည်</h2>
              <p className="text-xs text-slate-500 mt-1 break-words">{this.state.message}</p>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-plum-900 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-plum-800"
            >
              <RefreshCw className="w-4 h-4" /> စာမျက်နှာ ပြန်ဖွင့်မည်
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
