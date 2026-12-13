pragma circom 2.1.5;
include "./utils/hash_sign.circom";
include "./utils/email_nullifier.circom";

template SignatureFixture() {
    signal input signature[17];
    signal output sign_hash;
    signal output nullifier;
    signal output limbs[9];
    (sign_hash, limbs) <== HashSign(121,17)(signature);
    nullifier <== EmailNullifier()(sign_hash);
}
component main = SignatureFixture();
