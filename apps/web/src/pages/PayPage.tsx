import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle, Clock, Copy, Loader2, XCircle } from 'lucide-react';
import type { PublicPayment } from '../api/whatsapp';

/** Public page a customer opens from a UPI payment link: /pay/:code */
export default function PayPage() {
  const { code } = useParams<{ code: string }>();
  const [data, setData] = useState<PublicPayment | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  useEffect(() => {
    axios.get<PublicPayment>(`/api/v1/pay/${code}`)
      .then((res) => {
        // Razorpay links have their own payment page
        if (res.data.provider !== 'upi' && res.data.redirect_url) window.location.replace(res.data.redirect_url);
        else setData(res.data);
      })
      .catch((err) => setError(err.response?.data?.error || 'This payment link could not be loaded.'));
  }, [code]);

  const copyUpi = () => {
    if (!data?.upi_id) return;
    navigator.clipboard.writeText(data.upi_id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-start sm:items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-200 p-6 text-center">
        {error ? (
          <>
            <XCircle className="h-10 w-10 text-gray-400 mx-auto" />
            <p className="mt-3 text-gray-700">{error}</p>
          </>
        ) : !data ? (
          <Loader2 className="h-8 w-8 animate-spin text-gray-400 mx-auto my-8" />
        ) : (
          <>
            <div className="text-sm text-gray-500">Pay {data.payee}</div>
            <div className="text-3xl font-bold text-gray-900 mt-1">{data.amount_label}</div>
            <div className="text-sm text-gray-600 mt-1">{data.description}</div>

            {data.status === 'paid' ? (
              <div className="mt-6 text-green-700">
                <CheckCircle className="h-10 w-10 mx-auto" />
                <p className="mt-2 font-medium">This has been paid. Thank you!</p>
              </div>
            ) : data.status !== 'created' || !data.upi_uri ? (
              <div className="mt-6 text-gray-600">
                <Clock className="h-10 w-10 mx-auto text-gray-400" />
                <p className="mt-2">
                  {data.status === 'cancelled' ? 'This payment link was cancelled.' : 'This payment link has expired.'} Please ask {data.business || 'the business'} for a new one.
                </p>
              </div>
            ) : (
              <>
                <a href={data.upi_uri}
                  className="mt-6 block w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold">
                  Pay with a UPI app
                </a>
                <p className="text-xs text-gray-500 mt-2">Opens Google Pay, PhonePe, Paytm, BHIM or your bank's app.</p>
                <div className={isMobile ? 'mt-6 pt-6 border-t border-gray-100' : 'mt-6'}>
                  <p className="text-sm text-gray-600 mb-3">{isMobile ? 'Or scan from another phone' : 'Scan with any UPI app'}</p>
                  <div className="inline-block p-3 bg-white border border-gray-200 rounded-xl">
                    <QRCodeSVG value={data.upi_uri} size={200} />
                  </div>
                </div>
                {data.upi_id && (
                  <button onClick={copyUpi} className="mt-4 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
                    UPI ID: <span className="font-mono">{data.upi_id}</span> <Copy className="h-3.5 w-3.5" /> {copied && <span className="text-green-600">Copied</span>}
                  </button>
                )}
                <p className="text-xs text-gray-500 mt-4">
                  After paying, send a screenshot or the UPI reference on WhatsApp so {data.business || 'the business'} can confirm it.
                  {data.reference && <> Reference: <span className="font-mono">{data.reference}</span></>}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
